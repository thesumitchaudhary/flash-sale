import "dotenv/config";
import prisma from "../src/config/database.js";
import { redis } from "../src/config/redis.js";
import { reservationQueue } from "../src/queues/reservation.queue.js";

const API_URL = process.env.API_URL ?? "http://localhost:5000";
const LIVE_PRODUCT_ID = "product-1";
const TEST_PRODUCT_ID = "product-lifecycle-test";

type ApiSuccess<T> = { success: true; data: T };
type ApiFailure = {
  success: false;
  error: { code: string; message: string };
};

type ReservationPayload = {
  id: string;
  userId: string;
  status: string;
};

type ProductSnapshot = {
  availableStock: number;
  reservedStock: number;
  soldStock: number;
  totalStock: number;
};

async function request<T>(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; body: ApiSuccess<T> | ApiFailure }> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const body = (await response.json()) as ApiSuccess<T> | ApiFailure;
  return { status: response.status, body };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function reserve(userId: string, productId: string) {
  return request<{ reservation: ReservationPayload; product: ProductSnapshot }>(
    "/api/reservations",
    {
      method: "POST",
      body: JSON.stringify({ userId, productId }),
    },
  );
}

async function pay(reservationId: string, userId: string) {
  return request<{ alreadyPaid: boolean; order: { id: string } }>(
    `/api/reservations/${reservationId}/pay`,
    {
      method: "POST",
      body: JSON.stringify({ userId }),
    },
  );
}

async function snapshotLiveSale() {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: LIVE_PRODUCT_ID },
  });
  const reservations = await prisma.reservation.findMany({
    where: { productId: LIVE_PRODUCT_ID },
    orderBy: { id: "asc" },
  });
  const orders = await prisma.order.findMany({
    where: { reservation: { productId: LIVE_PRODUCT_ID } },
    orderBy: { id: "asc" },
  });

  return {
    availableStock: product.availableStock,
    totalStock: product.totalStock,
    reservationIds: reservations.map((reservation) => reservation.id),
    orderIds: orders.map((order) => order.id),
  };
}

async function cleanupTestProduct(): Promise<void> {
  const reservations = await prisma.reservation.findMany({
    where: { productId: TEST_PRODUCT_ID },
    select: { id: true },
  });
  const reservationIds = reservations.map((reservation) => reservation.id);

  if (reservationIds.length > 0) {
    await prisma.order.deleteMany({
      where: { reservationId: { in: reservationIds } },
    });
    await prisma.reservation.deleteMany({
      where: { id: { in: reservationIds } },
    });
  }

  await prisma.product.deleteMany({
    where: { id: TEST_PRODUCT_ID },
  });
}

async function pickUsers(): Promise<[string, string, string]> {
  const candidates = Array.from(
    { length: 20 },
    (_, index) => `user-${index + 1}`,
  );
  const freeUsers: string[] = [];

  for (const userId of candidates) {
    const active = await prisma.reservation.findFirst({
      where: { userId, status: "ACTIVE" },
    });
    if (!active) {
      freeUsers.push(userId);
    }
  }

  assert(freeUsers.length >= 3, "Need 3 users without an ACTIVE reservation");
  return [freeUsers[0]!, freeUsers[1]!, freeUsers[2]!];
}

async function testLiveSaleUnchangedGuards() {
  const live = await snapshotLiveSale();
  const confirmed = await prisma.reservation.findFirst({
    where: { productId: LIVE_PRODUCT_ID, status: "CONFIRMED" },
  });

  if (live.availableStock === 0) {
    const unusedUser = (await pickUsers())[0];
    const unusedReserve = await reserve(unusedUser, LIVE_PRODUCT_ID);
    assert(
      unusedReserve.status === 409,
      "Sold-out live product should reject new reservations",
    );
    assert(!unusedReserve.body.success, "Sold-out reserve should fail");
    if (!unusedReserve.body.success) {
      assert(
        unusedReserve.body.error.code === "SOLD_OUT",
        "Sold-out reserve should return SOLD_OUT",
      );
    }

    if (confirmed) {
      const confirmedReserve = await reserve(confirmed.userId, LIVE_PRODUCT_ID);
      assert(
        confirmedReserve.status === 409,
        "Confirmed user should also be blocked when stock is zero",
      );
      assert(
        !confirmedReserve.body.success,
        "Confirmed sold-out reserve should fail",
      );
      if (!confirmedReserve.body.success) {
        assert(
          confirmedReserve.body.error.code === "SOLD_OUT",
          "Confirmed user must be blocked by stock, not a lifetime purchase rule",
        );
      }

      const duplicatePay = await pay(confirmed.id, confirmed.userId);
      assert(
        duplicatePay.body.success,
        "Duplicate payment on live confirmed reservation should succeed",
      );
      if (duplicatePay.body.success) {
        assert(
          duplicatePay.body.data.alreadyPaid,
          "Duplicate payment should be idempotent",
        );
      }
    }
  }

  const after = await snapshotLiveSale();
  assert(
    after.availableStock === live.availableStock &&
      after.reservationIds.join() === live.reservationIds.join() &&
      after.orderIds.join() === live.orderIds.join(),
    "Live sale data changed during read-only guards",
  );
}

async function testLifecycleOnIsolatedProduct() {
  await cleanupTestProduct();
  await prisma.product.create({
    data: {
      id: TEST_PRODUCT_ID,
      name: "Lifecycle Test Product",
      price: 1499,
      totalStock: 2,
      availableStock: 2,
    },
  });

  const [userA, userB, userC] = await pickUsers();

  const first = await reserve(userA, TEST_PRODUCT_ID);
  assert(
    first.body.success && first.status === 201,
    "First reservation should succeed",
  );
  if (!first.body.success) {
    throw new Error("First reservation failed");
  }
  const firstReservationId = first.body.data.reservation.id;

  const activeAgain = await reserve(userA, TEST_PRODUCT_ID);
  assert(
    activeAgain.status === 409,
    "ACTIVE user must not reserve another unit",
  );
  assert(!activeAgain.body.success, "ACTIVE re-reserve should fail");
  if (!activeAgain.body.success) {
    assert(
      activeAgain.body.error.code === "ACTIVE_RESERVATION_EXISTS",
      "Expected ACTIVE_RESERVATION_EXISTS",
    );
  }

  const paid = await pay(firstReservationId, userA);
  assert(paid.body.success, "Payment should succeed");
  if (!paid.body.success) {
    throw new Error("Payment failed");
  }
  const orderId = paid.body.data.order.id;

  const duplicatePay = await pay(firstReservationId, userA);
  assert(duplicatePay.body.success, "Duplicate payment should succeed");
  if (duplicatePay.body.success) {
    assert(
      duplicatePay.body.data.alreadyPaid,
      "Duplicate payment should be marked alreadyPaid",
    );
    assert(
      duplicatePay.body.data.order.id === orderId,
      "Duplicate payment must return the same order",
    );
  }

  const ordersForFirst = await prisma.order.count({
    where: { reservationId: firstReservationId },
  });
  assert(ordersForFirst === 1, "Each reservation can create only one order");

  const afterConfirm = await reserve(userA, TEST_PRODUCT_ID);
  assert(
    afterConfirm.body.success && afterConfirm.status === 201,
    "CONFIRMED user should reserve again when stock is available",
  );
  if (!afterConfirm.body.success) {
    throw new Error("Confirmed user could not reserve again");
  }
  const secondReservationId = afterConfirm.body.data.reservation.id;

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${secondReservationId}
  `;

  const expiredPay = await pay(secondReservationId, userA);
  assert(expiredPay.status === 409, "Expired reservation payment should fail");

  const afterExpire = await reserve(userA, TEST_PRODUCT_ID);
  assert(
    afterExpire.body.success && afterExpire.status === 201,
    "EXPIRED user should reserve again when stock is available",
  );
  if (!afterExpire.body.success) {
    throw new Error("Expired user could not reserve again");
  }
  const thirdReservationId = afterExpire.body.data.reservation.id;

  const productAfterThird = await prisma.product.findUniqueOrThrow({
    where: { id: TEST_PRODUCT_ID },
  });
  assert(
    productAfterThird.availableStock === 0,
    "Isolated product should be sold out after filling remaining stock",
  );

  const soldOutReserve = await reserve(userB, TEST_PRODUCT_ID);
  assert(
    soldOutReserve.status === 409,
    "Sold-out product should reject new reservations",
  );
  assert(!soldOutReserve.body.success, "Sold-out reserve should fail");
  if (!soldOutReserve.body.success) {
    assert(soldOutReserve.body.error.code === "SOLD_OUT", "Expected SOLD_OUT");
  }

  const payWhenSoldOut = await pay(thirdReservationId, userA);
  assert(
    payWhenSoldOut.body.success,
    "ACTIVE reservation must still be payable when available stock is zero",
  );

  const unusedSoldOut = await reserve(userC, TEST_PRODUCT_ID);
  assert(
    unusedSoldOut.status === 409,
    "All users must be blocked when stock is zero",
  );

  const confirmedCount = await prisma.reservation.count({
    where: { productId: TEST_PRODUCT_ID, status: "CONFIRMED" },
  });
  const orderCount = await prisma.order.count({
    where: { reservation: { productId: TEST_PRODUCT_ID } },
  });
  assert(
    confirmedCount === orderCount,
    "Confirmed reservations and orders must match",
  );
}

async function main() {
  const health = await request<{ status: string }>("/api/health");
  assert(health.body.success, "API health check failed");

  const liveBefore = await snapshotLiveSale();
  await testLiveSaleUnchangedGuards();
  await testLifecycleOnIsolatedProduct();
  await cleanupTestProduct();
  const liveAfter = await snapshotLiveSale();

  assert(
    liveAfter.availableStock === liveBefore.availableStock &&
      liveAfter.totalStock === liveBefore.totalStock &&
      liveAfter.reservationIds.join() === liveBefore.reservationIds.join() &&
      liveAfter.orderIds.join() === liveBefore.orderIds.join(),
    "Existing live sale data was modified",
  );

  console.log("Reservation lifecycle tests passed.");
  console.log(
    JSON.stringify(
      {
        liveAvailableStock: liveAfter.availableStock,
        liveReservations: liveAfter.reservationIds.length,
        liveOrders: liveAfter.orderIds.length,
      },
      null,
      2,
    ),
  );
}

main()
  .catch(async (error) => {
    console.error("Reservation lifecycle tests failed:", error);
    try {
      await cleanupTestProduct();
    } catch (cleanupError) {
      console.error("Failed to clean up isolated test product:", cleanupError);
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await reservationQueue.close();
    await redis.quit();
    await prisma.$disconnect();
    process.exit(process.exitCode ?? 0);
  });
