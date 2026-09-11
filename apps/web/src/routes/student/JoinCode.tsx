import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { JoinCodeInput } from "../../components/JoinCodeInput";
import { Button } from "../../components/ui/button";

export function JoinCode() {
  const [code, setCode] = React.useState("");
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4">
      <Link to="/" className="mb-8 font-display text-lg font-bold text-ink-primary">
        Parakh
      </Link>
      <h1 className="font-display text-2xl font-semibold text-ink-primary">Enter your join code</h1>
      <p className="mt-1 text-sm text-ink-muted">Your teacher will have shared a 6-character code.</p>
      <div className="mt-8">
        <JoinCodeInput value={code} onChange={setCode} onComplete={(v) => navigate(`/join/${v}`)} />
      </div>
      <Button
        size="lg"
        className="mt-8"
        disabled={code.replace(/\s/g, "").length < 6}
        onClick={() => navigate(`/join/${code}`)}
      >
        Continue
      </Button>
    </div>
  );
}
