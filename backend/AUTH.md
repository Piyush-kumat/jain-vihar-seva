# Better Auth rollout

Apply migrations in numeric order to D1. Existing installations through 0003 only need
`migrations/0004_better_auth.sql`. It adds identity views and new session tables.
Keep the old tables during rollout. The Worker ignores old app_sessions tokens.

Provide BETTER_AUTH_SECRET as a private Worker secret before switching traffic.
Use a stable, randomly generated value with at least 32 bytes of entropy per
environment. Never place it in Expo, Vite or source control. Local Worker tests
generate a temporary secret. The health endpoint only checks database connectivity.

Clients keep the same mobile and password API. Registration writes the profile and
credential together in D1. Better Auth signs in using a private mobile.invalid alias
and issues a signed bearer token. No email is sent or phone ownership verified.
Existing users must sign in once after rollout. Successful legacy logins upgrade
PBKDF2 hashes to scrypt. Sessions expire after 30 days or on logout.

Before production rollout, test sign-in and logout against a staging D1 binding
and measure Worker CPU usage for scrypt. The separate file-based pilot server
does not share these sessions.
