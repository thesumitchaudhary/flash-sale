import "dotenv/config";
import prisma from "../src/config/database.js";
import { redis } from "../src/config/redis.js";
import { reservationQueue } from "../src/queues/reservation.queue.js";

const API_URL = process.env.API_URL ?? "http://localhost:5000";
const PRODUCT_ID = "product-1";

type ApiSuccess<T> = { success: true; data: T };
type ApiFailure = {
  success: false;
  error: { code: string; message: string };
};

type ProductSnapshot = {
  availableStock: number;
  reservedStock: number;
  soldStock: number;
  totalStock: number;
};

type ReservationPayload = {
  id: string;
  userId: string;
  status: string;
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

async function getProduct(): Promise<ProductSnapshot> {
  const result = await request<ProductSnapshot>(`/api/products/${PRODUCT_ID}`);
  if (!result.body.success) {
    throw new Error(result.body.error.message);
  }
  return result.body.data;
}

async function assertInvariant(label: string): Promise<void> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: PRODUCT_ID },
  });
  const active = await prisma.reservation.count({
    where: { productId: PRODUCT_ID, status: "ACTIVE" },
  });
  const confirmed = await prisma.reservation.count({
    where: { productId: PRODUCT_ID, status: "CONFIRMED" },
  });
  const orders = await prisma.order.count();
  const total = product.availableStock + active + confirmed;

  if (product.availableStock < 0) {
    throw new Error(`${label}: available stock is negative`);
  }
  if (total !== product.totalStock) {
    throw new Error(
      `${label}: invariant failed available(${product.availableStock}) + active(${active}) + confirmed(${confirmed}) = ${total}, expected ${product.totalStock}`,
    );
  }
  if (orders !== confirmed) {
    throw new Error(
      `${label}: orders(${orders}) !== confirmed reservations(${confirmed})`,
    );
  }
}

async function resetSaleState(): Promise<void> {
  await prisma.order.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.product.update({
    where: { id: PRODUCT_ID },
    data: { availableStock: 5, totalStock: 5 },
  });
  await reservationQueue.obliterate({ force: true });
}

async function reserve(userId: string) {
  return request<{ reservation: ReservationPayload; product: ProductSnapshot }>(
    "/api/reservations",
    {
      method: "POST",
      body: JSON.stringify({ userId, productId: PRODUCT_ID }),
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

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function testTwentyConcurrentUsers() {
  await resetSaleState();
  const users = Array.from({ length: 20 }, (_, index) => `user-${index + 1}`);
  const results = await Promise.allSettled(
    users.map((userId) => reserve(userId)),
  );

  const fulfilled = results.filter(
    (
      result,
    ): result is PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>> =>
      result.status === "fulfilled",
  );

  const successes = fulfilled.filter((result) => result.value.status === 201);
  const soldOut = fulfilled.filter(
    (result) =>
      result.value.status === 409 &&
      !result.value.body.success &&
      result.value.body.error.code === "SOLD_OUT",
  );

  const product = await getProduct();
  const dbProduct = await prisma.product.findUniqueOrThrow({
    where: { id: PRODUCT_ID },
  });

  assert(results.length === 20, "Expected 20 total requests");
  assert(
    successes.length === 5,
    `Expected 5 successful reservations, got ${successes.length}`,
  );
  assert(
    soldOut.length === 15,
    `Expected 15 sold-out responses, got ${soldOut.length}`,
  );
  assert(product.availableStock === 0, "Expected available stock 0");
  assert(dbProduct.availableStock === 0, "Expected DB available stock 0");
  assert(dbProduct.availableStock >= 0, "Oversold units detected");
  await assertInvariant("20 concurrent users");

  return {
    totalRequests: 20,
    successfulReservations: successes.length,
    soldOutResponses: soldOut.length,
    availableStock: product.availableStock,
    oversoldUnits: Math.max(0, 5 - successes.length - product.availableStock),
  };
}

async function testSameUserConcurrentReservations() {
  await resetSaleState();
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => reserve("user-1")),
  );
  const fulfilled = results.filter(
    (
      result,
    ): result is PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>> =>
      result.status === "fulfilled",
  );
  const successes = fulfilled.filter((result) => result.value.status === 201);
  const conflicts = fulfilled.filter((result) => result.value.status === 409);
  const product = await getProduct();

  assert(
    successes.length === 1,
    `Expected 1 success for same user, got ${successes.length}`,
  );
  assert(
    conflicts.length === 4,
    `Expected 4 conflicts for same user, got ${conflicts.length}`,
  );
  assert(
    product.availableStock === 4,
    "Same-user race should consume only 1 unit",
  );
  await assertInvariant("same user concurrent reservations");
}

async function testDuplicatePayment() {
  await resetSaleState();
  const created = await reserve("user-2");
  assert(created.body.success, "Reservation for duplicate payment test failed");
  const reservationId = created.body.data.reservation.id;

  const [first, second] = await Promise.all([
    pay(reservationId, "user-2"),
    pay(reservationId, "user-2"),
  ]);

  assert(
    first.body.success && second.body.success,
    "Duplicate payments should both succeed",
  );
  if (first.body.success && second.body.success) {
    assert(
      first.body.data.order.id === second.body.data.order.id,
      "Duplicate payments must return the same order",
    );
  }

  const orders = await prisma.order.count();
  assert(
    orders === 1,
    `Expected 1 order after duplicate payment, got ${orders}`,
  );
  const product = await getProduct();
  assert(
    product.availableStock === 4,
    "Payment must not decrement stock again",
  );
  assert(product.soldStock === 1, "Expected 1 sold unit");
  await assertInvariant("duplicate payment");
}

async function testPaymentAfterExpiration() {
  await resetSaleState();
  const created = await reserve("user-3");
  assert(
    created.body.success,
    "Reservation for expiration payment test failed",
  );
  const reservationId = created.body.data.reservation.id;

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${reservationId}
  `;

  const payment = await pay(reservationId, "user-3");
  assert(payment.status === 409, "Payment after expiration should be rejected");
  assert(!payment.body.success, "Payment after expiration should fail");
  if (!payment.body.success) {
    assert(
      payment.body.error.code === "RESERVATION_EXPIRED",
      "Expected RESERVATION_EXPIRED",
    );
  }

  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
  });
  const product = await getProduct();
  assert(
    reservation.status === "EXPIRED",
    "Overdue reservation should be expired",
  );
  assert(
    product.availableStock === 5,
    "Expired reservation should restore stock",
  );
  await assertInvariant("payment after expiration");
}

async function testConcurrentPaymentAndExpiration() {
  await resetSaleState();
  const created = await reserve("user-4");
  assert(created.body.success, "Reservation for concurrent pay/expire failed");
  const reservationId = created.body.data.reservation.id;

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${reservationId}
  `;

  const [payment] = await Promise.all([
    pay(reservationId, "user-4"),
    request(`/api/reservations/user/user-4`),
  ]);

  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
  });
  const orders = await prisma.order.count({
    where: { reservationId },
  });

  assert(
    reservation.status !== "ACTIVE",
    "Reservation should not remain ACTIVE",
  );
  if (reservation.status === "CONFIRMED") {
    assert(
      payment.body.success,
      "Confirmed reservation should have successful payment",
    );
    assert(orders === 1, "Confirmed reservation should have one order");
  } else {
    assert(
      reservation.status === "EXPIRED",
      "Losing payment should expire reservation",
    );
    assert(orders === 0, "Expired reservation must not create an order");
    assert(payment.status === 409, "Expired payment should be rejected");
  }

  await assertInvariant("concurrent payment and expiration");
}

async function testDuplicateExpirationJobs() {
  await resetSaleState();
  const created = await reserve("user-5");
  assert(created.body.success, "Reservation for duplicate expiration failed");
  const reservationId = created.body.data.reservation.id;

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${reservationId}
  `;

  await Promise.all([
    request(`/api/reservations/user/user-5`),
    request(`/api/reservations/user/user-5`),
    reservationQueue.add(
      "expire-reservation",
      { reservationId },
      { jobId: `${reservationId}-dup-1` },
    ),
    reservationQueue.add(
      "expire-reservation",
      { reservationId },
      { jobId: `${reservationId}-dup-2` },
    ),
  ]);

  await new Promise((resolve) => setTimeout(resolve, 1500));

  const reservation = await prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
  });
  const product = await getProduct();
  assert(reservation.status === "EXPIRED", "Reservation should expire once");
  assert(
    product.availableStock === 5,
    "Duplicate expiration must restore stock once",
  );
  await assertInvariant("duplicate expiration jobs");
}

async function testRecoveryAfterLostQueueJob() {
  await resetSaleState();
  const created = await reserve("user-6");
  assert(created.body.success, "Reservation for recovery test failed");
  const reservationId = created.body.data.reservation.id;

  const job = await reservationQueue.getJob(reservationId);
  if (job) {
    await job.remove();
  }

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${reservationId}
  `;

  const started = Date.now();
  let recovered = false;
  while (Date.now() - started < 20_000) {
    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    });
    if (reservation.status === "EXPIRED") {
      recovered = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  assert(
    recovered,
    "Recovery job should expire reservation after Redis job loss",
  );
  const product = await getProduct();
  assert(product.availableStock === 5, "Recovery should restore stock");
  await assertInvariant("queue loss recovery");
}

async function testQueueSchedulingFailureRecovery() {
  await resetSaleState();
  const created = await reserve("user-7");
  assert(created.body.success, "Reservation for queue-failure recovery failed");
  const reservationId = created.body.data.reservation.id;

  const job = await reservationQueue.getJob(reservationId);
  if (job) {
    await job.remove();
  }

  const active = await prisma.reservation.findUniqueOrThrow({
    where: { id: reservationId },
  });
  assert(
    active.status === "ACTIVE",
    "Reservation should remain ACTIVE after queue loss",
  );

  await prisma.$executeRaw`
    UPDATE "Reservation"
    SET "expiresAt" = NOW() - INTERVAL '1 second'
    WHERE id = ${reservationId}
  `;

  const started = Date.now();
  let recovered = false;
  while (Date.now() - started < 20_000) {
    const reservation = await prisma.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    });
    if (reservation.status === "EXPIRED") {
      recovered = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  assert(
    recovered,
    "PostgreSQL recovery should expire reservation if queue scheduling failed",
  );
  await assertInvariant("queue scheduling failure");
}

async function main() {
  const health = await request<{ status: string }>("/api/health");
  assert(health.body.success, "API health check failed");

  const product = await prisma.product.findUnique({
    where: { id: PRODUCT_ID },
  });
  const users = await prisma.user.count();
  const existingReservations = await prisma.reservation.count();
  const existingOrders = await prisma.order.count();
  assert(product, "Seed product-1 before running tests");
  assert(users >= 20, "Seed 20 users before running tests");

  const allowReset = process.argv.includes("--reset");
  if ((existingReservations > 0 || existingOrders > 0) && !allowReset) {
    throw new Error(
      "Existing reservations or orders found. Re-run with --reset only if you intend to clear sale state.",
    );
  }

  const concurrent = await testTwentyConcurrentUsers();
  await testSameUserConcurrentReservations();
  await testDuplicatePayment();
  await testPaymentAfterExpiration();
  await testConcurrentPaymentAndExpiration();
  await testDuplicateExpirationJobs();
  await testRecoveryAfterLostQueueJob();
  await testQueueSchedulingFailureRecovery();

  await resetSaleState();

  console.log("Concurrency test results:");
  console.log(JSON.stringify(concurrent, null, 2));
  console.log("All concurrency scenarios passed.");
}

main()
  .catch((error) => {
    console.error("Concurrency tests failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await reservationQueue.close();
    await redis.quit();
    await prisma.$disconnect();
    process.exit(process.exitCode ?? 0);
  });
