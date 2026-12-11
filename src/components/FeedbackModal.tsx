import { useState, useEffect } from "react";
import { CheckCircle2, MessageSquare, Send } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type FeedbackCategory = "idea" | "issue" | "praise" | "other";

interface FeedbackModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultSenderName?: string;
  defaultSenderContact?: string;
}

export function FeedbackModal({
  open,
  onOpenChange,
  defaultSenderName = "",
  defaultSenderContact = "",
}: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [message, setMessage] = useState("");
  const [senderContact, setSenderContact] = useState(defaultSenderContact);
  const [senderName, setSenderName] = useState(defaultSenderName);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Sync defaults whenever opened or when profile data becomes available
  useEffect(() => {
    if (open) {
      if (defaultSenderName && !senderName) setSenderName(defaultSenderName);
      if (defaultSenderContact && !senderContact) setSenderContact(defaultSenderContact);
    }
  }, [open, defaultSenderName, defaultSenderContact]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMessage = message.trim();
    const cleanContact = senderContact.trim();

    if (!cleanMessage) {
      toast.error("Please enter a message.");
      return;
    }

    if (!cleanContact) {
      toast.error("Please provide an email or WhatsApp contact so we can reach you.");
      return;
    }

    setSubmitting(true);
    try {
      const pageUrl = typeof window !== "undefined" ? window.location.pathname : "";
      const { data: authData } = await supabase.auth.getUser();

      const { error } = await supabase.from("feedback_messages").insert({
        category,
        message: cleanMessage,
        sender_contact: cleanContact,
        sender_name: senderName.trim() || null,
        page_url: pageUrl,
        user_id: authData.user?.id ?? null,
      });

      if (error) throw error;

      setSubmitted(true);
      toast.success("Thank you for your feedback!");
      setTimeout(() => {
        onOpenChange(false);
        setSubmitted(false);
        setMessage("");
      }, 1800);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send feedback";
      toast.error(`Could not submit: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px] p-6 bg-stone-900 text-stone-100 border border-stone-800 shadow-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="h-7 w-7 rounded-full bg-stone-800 flex items-center justify-center text-amber-400">
              <MessageSquare className="h-4 w-4" />
            </div>
            <DialogTitle className="font-serif text-xl font-normal text-stone-100">
              Share Feedback
            </DialogTitle>
          </div>
          <p className="text-xs text-stone-400">
            Help us shape SendCart. Tell us what’s working well, what needs fixing, or features you’d like to see next.
          </p>
        </DialogHeader>

        {submitted ? (
          <div className="py-8 text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-emerald-500/10 text-emerald-400 mx-auto flex items-center justify-center border border-emerald-500/20">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="font-semibold text-stone-100 text-sm">Feedback Received</h3>
            <p className="text-xs text-stone-400 max-w-xs mx-auto">
              Thank you for taking the time to share your thoughts with us.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 mt-2">
            <div className="flex gap-2">
              {(["idea", "issue", "praise", "other"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`text-[10px] uppercase tracking-wider px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                    category === cat
                      ? "bg-amber-500 text-stone-950 border-amber-500 font-semibold"
                      : "bg-stone-800/60 text-stone-400 border-stone-700 hover:border-stone-500"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div>
              <label className="text-[11px] font-medium text-stone-300 block mb-1">
                Your Contact (WhatsApp or Email) <span className="text-rose-400">*</span>
              </label>
              <Input
                required
                value={senderContact}
                onChange={(e) => setSenderContact(e.target.value)}
                placeholder="e.g. 08012345678 or vendor@gmail.com"
                className="bg-stone-950 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs h-9"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-stone-300 block mb-1">
                Name or Store Name (optional)
              </label>
              <Input
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g. Favour / Chic Wears"
                className="bg-stone-950 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs h-9"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-stone-300 block mb-1">
                Message <span className="text-rose-400">*</span>
              </label>
              <Textarea
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What can we do to make your experience better?"
                rows={3}
                className="bg-stone-950 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs resize-none"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting || !message.trim() || !senderContact.trim()}
              className="w-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs h-9 gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Sending..." : "Send Feedback"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
