/** OAuth scopes, shared by the server and the consent screen (which is a client component). */
export const SCOPE = "kerncms";
/** For other apps (a CRM) that create customers and connect websites. Only administrators can grant it. */
export const INTEGRATION_SCOPE = "kerncms:integration";
export const SCOPES = [SCOPE, INTEGRATION_SCOPE] as const;
