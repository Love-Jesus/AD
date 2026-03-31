import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export const sendInstallEmail = async (data: {
  widgetId: string;
  toEmail: string;
}): Promise<{ success: boolean }> => {
  const sendInstallEmailFn = httpsCallable(functions, "sendInstallEmail");
  const result = await sendInstallEmailFn(data);
  const payload = result.data as { success?: boolean };

  if (!payload?.success) {
    throw new Error("Install email was not sent. Verify the recipient address and try again.");
  }

  return { success: true };
};
