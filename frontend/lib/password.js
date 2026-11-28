import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
const BCRYPT_ROUNDS = 12;
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString("base64url"), BCRYPT_ROUNDS);
export function hashPassword(password) {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
}
export async function verifyPassword(password, passwordHash) {
    return bcrypt.compare(password, passwordHash ?? (await dummyPasswordHash));
}
