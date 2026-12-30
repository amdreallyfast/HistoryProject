// A browser that is already signed in, for the specs that edit events (playwright.config.ts uses
// it for all of them; specs about signing in turn it off). Shape: src/api/loginTokens.js.
export const SIGNED_IN = {
  cookies: [],
  origins: [{
    origin: 'http://localhost:5173',
    localStorage: [
      { name: 'historyproject.login', value: JSON.stringify({ accessToken: 'test-access', refreshToken: 'test-refresh', expiresAt: 4102444800000 }) },
      { name: 'historyproject.account', value: JSON.stringify({ email: 'owner@example.com', displayName: 'amdreallyfast', canEdit: true, twoFactorEnabled: true, recoveryCodesLeft: 10 }) },
    ],
  }],
}
export const SIGNED_OUT = { cookies: [], origins: [] }
