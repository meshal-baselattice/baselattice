/* Admin sign-in for tests: the password each test file sets in ADMIN_PASSWORD. */
export const adminLogin = call => call('/api/admin/login', { password: process.env.ADMIN_PASSWORD });
