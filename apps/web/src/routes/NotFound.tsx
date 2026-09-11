import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";

export function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-4 text-center">
      <p className="font-display text-6xl font-bold text-ink-primary">404</p>
      <p className="text-ink-secondary">We couldn't find that page.</p>
      <Button asChild>
        <Link to="/">Back to Parakh</Link>
      </Button>
    </div>
  );
}
