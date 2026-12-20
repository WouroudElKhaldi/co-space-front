"use client";

import { createAuthClient } from "better-auth/react";

// For client components: sign in, sign up, sign out, reset password, and useSession().
// It talks to /api/auth on the same origin, so it needs no address.
export const authClient = createAuthClient({
  // `locale` is the only extra field a person may set while signing up; the role never comes from the browser.
  fetchOptions: { credentials: "same-origin" },
});

export const { signIn, signUp, signOut, useSession, requestPasswordReset, resetPassword } = authClient;
