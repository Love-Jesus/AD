import { useState } from "react";
import { MessageCircle, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendSupportMessage } from "@/services/support";
import { toast } from "@/components/ui/use-toast";

export function SupportChat({ adminAvailable }: { adminAvailable: boolean }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [chatId, setChatId] = useState<string | undefined>(undefined);

  const handleSend = async () => {
    if (!message.trim() || sending) return;

    if (!adminAvailable) {
      toast({
        title: "Support is offline",
        description: "Please email support or try again later.",
      });
      return;
    }

    try {
      setSending(true);
      const nextChatId = await sendSupportMessage(message.trim(), chatId);
      setChatId(nextChatId);
      setMessage("");
      toast({ title: "Message sent", description: "Support will reply in inbox." });
    } catch (error) {
      console.error("Failed to send support message:", error);
      toast({ title: "Failed to send", description: "Please try again." });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {open ? (
        <div className="w-80 rounded-lg border bg-background p-3 shadow-xl">
          <div className="mb-2 text-sm font-medium">Support chat</div>
          <div className="mb-3 text-xs text-muted-foreground">
            {adminAvailable ? "Ask a question and we will follow up quickly." : "Support is currently offline."}
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Type your message"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleSend();
                }
              }}
            />
            <Button size="icon" onClick={() => void handleSend()} disabled={sending || !message.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      ) : (
        <Button size="icon" className="h-12 w-12 rounded-full" onClick={() => setOpen(true)}>
          <MessageCircle className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}
