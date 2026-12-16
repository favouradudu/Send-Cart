import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    // Sync initial state from the html element
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("sendcart_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("sendcart_theme", "light");
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`theme-toggle-btn ${className}`}
    >
      {isDark ? (
        <Sun size={15} className="theme-toggle-icon" />
      ) : (
        <Moon size={15} className="theme-toggle-icon" />
      )}
    </button>
  );
}
