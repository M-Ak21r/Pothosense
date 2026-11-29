export const MIN_PASSWORD_LENGTH = 12;
export function normalizeEmail(value) {
    if (typeof value !== "string")
        return null;
    const email = value.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return null;
    }
    return email;
}
export function normalizeName(value) {
    if (typeof value !== "string")
        return null;
    const name = value.trim();
    return name.length >= 1 && name.length <= 100 ? name : null;
}
export function isValidPassword(value) {
    return (typeof value === "string" &&
        value.length >= MIN_PASSWORD_LENGTH &&
        Buffer.byteLength(value, "utf8") <= 72);
}
export function isUserRole(value) {
    return value === "ADMIN" || value === "INSPECTOR";
}
