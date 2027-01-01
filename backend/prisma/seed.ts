import prisma from "../src/config/database.js";

async function main() {
  const users = Array.from({ length: 20 }, (_, index) => ({
    id: `user-${index + 1}`,
    name: `User ${index + 1}`,
  }));

  await prisma.user.createMany({
    data: users,
    skipDuplicates: true,
  });

  console.log("20 sample users seeded");

  const product = await prisma.product.upsert({
    where: {
      id: "product-1",
    },
    update: {},
    create: {
      id: "product-1",
      name: "Wireless Headphones",
      price: 1499,
      totalStock: 5,
      availableStock: 5,
    },
  });

  console.log("Product seeded:", product.name, {
    totalStock: product.totalStock,
    availableStock: product.availableStock,
  });
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });