import { useEffect, useRef, useState } from "react";
import { MessageSquareText, Send, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type FeedbackCategory = "idea" | "issue" | "praise" | "other";

export function FloatingFeedback() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [message, setMessage] = useState("");
  const [senderContact, setSenderContact] = useState("");
  const [senderName, setSenderName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Dragging state
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const isDragging = useRef(false);
  const dragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const buttonStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hasMovedSignificantly = useRef(false);

  // Initialize position to bottom-right
  useEffect(() => {
    if (typeof window !== "undefined") {
      const defaultX = Math.max(16, window.innerWidth - 120);
      const defaultY = Math.max(80, window.innerHeight - 100);
      setPosition({ x: defaultX, y: defaultY });
    }
  }, []);

  // Mouse drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    isDragging.current = true;
    hasMovedSignificantly.current = false;
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    buttonStartPos.current = position || { x: 0, y: 0 };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDragging.current) return;
      const dx = moveEvent.clientX - dragStartPos.current.x;
      const dy = moveEvent.clientY - dragStartPos.current.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        hasMovedSignificantly.current = true;
      }
      const newX = Math.min(Math.max(12, buttonStartPos.current.x + dx), window.innerWidth - 110);
      const newY = Math.min(Math.max(12, buttonStartPos.current.y + dy), window.innerHeight - 50);
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Touch drag handlers for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    isDragging.current = true;
    hasMovedSignificantly.current = false;
    dragStartPos.current = { x: touch.clientX, y: touch.clientY };
    buttonStartPos.current = position || { x: 0, y: 0 };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - dragStartPos.current.x;
    const dy = touch.clientY - dragStartPos.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      hasMovedSignificantly.current = true;
    }
    const newX = Math.min(Math.max(10, buttonStartPos.current.x + dx), window.innerWidth - 110);
    const newY = Math.min(Math.max(10, buttonStartPos.current.y + dy), window.innerHeight - 60);
    setPosition({ x: newX, y: newY });
  };

  const handleTouchEnd = () => {
    isDragging.current = false;
  };

  const handleClick = () => {
    if (hasMovedSignificantly.current) return; // Prevent opening dialog when dragged
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || !senderContact.trim()) {
      toast.error("Please include your message and a contact number or email so we can reply.");
      return;
    }

    setSubmitting(true);
    try {
      const pageUrl = typeof window !== "undefined" ? window.location.pathname : "";
      const { data: authData } = await supabase.auth.getUser();

      const { error } = await supabase.from("feedback_messages").insert({
        category,
        message: message.trim(),
        sender_contact: senderContact.trim(),
        sender_name: senderName.trim() || null,
        page_url: pageUrl,
        user_id: authData.user?.id ?? null,
      });

      if (error) throw error;

      setSubmitted(true);
      toast.success("Feedback sent to SendCart Admin!");
      setTimeout(() => {
        setOpen(false);
        setSubmitted(false);
        setMessage("");
      }, 2000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send feedback";
      toast.error(`Could not send: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleClick}
        style={
          position
            ? { left: `${position.x}px`, top: `${position.y}px` }
            : { right: "20px", bottom: "90px" }
        }
        className="fixed z-50 flex items-center gap-1.5 px-3 py-2 rounded-full bg-stone-900 text-stone-100 border border-stone-700/80 shadow-2xl hover:bg-stone-800 active:scale-95 transition-transform cursor-grab active:cursor-grabbing text-xs font-medium select-none"
        aria-label="Drag feedback button or tap to send feedback"
      >
        <MessageSquareText className="h-4 w-4 text-amber-400" />
        <span>Feedback</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[440px] p-6 bg-stone-900 text-stone-100 border border-stone-800">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl font-normal text-stone-100">
              Send note to Admin Office
            </DialogTitle>
            <p className="text-xs text-stone-400 mt-1">
              Have an idea, spotted an issue, or need assistance? Your note arrives in the Admin God-Eye office.
            </p>
          </DialogHeader>

          {submitted ? (
            <div className="py-8 text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-emerald-500/10 text-emerald-400 mx-auto flex items-center justify-center border border-emerald-500/20">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-stone-100 text-base">Feedback Received</h3>
              <p className="text-xs text-stone-400 max-w-xs mx-auto">
                Thank you! We will review your message and reply via your provided contact.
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
                    className={`text-[10px] uppercase tracking-wider px-2.5 py-1 rounded border transition-colors ${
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
                  How should the Admin reach you back? <span className="text-rose-400">*</span>
                </label>
                <Input
                  required
                  value={senderContact}
                  onChange={(e) => setSenderContact(e.target.value)}
                  placeholder="Your WhatsApp (+234...) or Email"
                  className="bg-stone-950 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs h-9"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-stone-300 block mb-1">
                  Your Name or Store Name (optional)
                </label>
                <Input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="e.g. Favour / Chic Lagos"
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
                  placeholder="What’s on your mind? What should we improve or fix?"
                  rows={3}
                  className="bg-stone-950 border-stone-800 text-stone-100 placeholder:text-stone-600 text-xs resize-none"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !message.trim() || !senderContact.trim()}
                className="w-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs h-9 gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? "Sending to Admin..." : "Submit to Admin Office"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
  }
