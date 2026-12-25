import { attempt, authClient } from "./client";
import { explain, type Message } from "./messages";
import { nextPath, withNext } from "./next-path";

const online = () => navigator.onLine;

/** The link in the email lands here, whether it worked or not. */
const afterVerifying = () => withNext("/verify-email?done=1", window.location.search);
export const next = () => nextPath(new URLSearchParams(window.location.search).get("next"));

export const signUp = (values: { name: string; email: string; password: string }) =>
  attempt(() => authClient.signUp.email({ ...values, callbackURL: afterVerifying() }));

export const signIn = (values: { email: string; password: string }) =>
  attempt(() => authClient.signIn.email({ ...values, callbackURL: afterVerifying() }));

export const sendVerification = async (email: string): Promise<Message | undefined> => {
  const { problem } = await attempt(() => authClient.sendVerificationEmail({ email, callbackURL: afterVerifying() }));
  return problem ? explain(problem, online()) : undefined;
};

export const sendReset = async (email: string): Promise<Message | undefined> => {
  const { problem } = await attempt(() => authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }));
  return problem ? explain(problem, online()) : undefined;
};

export const resetPassword = (token: string, newPassword: string) => attempt(() => authClient.resetPassword({ token, newPassword }));
export const verifyEmail = (token: string) => attempt(() => authClient.verifyEmail({ query: { token } }));

/** Off to Google. Only comes back with a message if that couldn't start. */
export const signInWithGoogle = async (): Promise<Message | undefined> => {
  const { data, problem } = await attempt(() => authClient.signIn.social({
    provider: "google",
    callbackURL: next(),
    errorCallbackURL: withNext("/sign-in", window.location.search),
  }));
  if (problem) return explain(problem, online());
  if (!data?.url) return { text: "Google sign-in isn’t working at the moment. Use your email instead." };
  window.location.assign(data.url);
};
