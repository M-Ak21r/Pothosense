import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const name = process.env.INITIAL_ADMIN_NAME?.trim();
const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.INITIAL_ADMIN_PASSWORD;

if (!name || name.length > 100) {
  console.error("Set INITIAL_ADMIN_NAME to a name between 1 and 100 characters.");
  process.exitCode = 1;
} else if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Set INITIAL_ADMIN_EMAIL to a valid email address.");
  process.exitCode = 1;
} else if (
  !password ||
  password.length < 12 ||
  Buffer.byteLength(password, "utf8") > 72
) {
  console.error("Set INITIAL_ADMIN_PASSWORD to 12–72 UTF-8 bytes.");
  process.exitCode = 1;
} else {
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(738291046)`;
      const existingAdmins = await transaction.user.count({
        where: { role: "ADMIN" },
      });
      if (existingAdmins > 0) {
        throw new Error("An administrator already exists; initial provisioning was refused.");
      }
      await transaction.user.create({
        data: { name, email, passwordHash, role: "ADMIN" },
      });
    });
    console.info(`Initial administrator created for ${email}.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Initial administrator creation failed.");
    process.exitCode = 1;
  }
}

await prisma.$disconnect();
