"use client";

import { useState } from "react";
import { GearIcon } from "./icons";
import { Button, Sheet } from "./ui";
import type { SessionInfo } from "@/lib/types";

interface Props {
  session: SessionInfo;
  onSwitch: () => void;
  onReset: () => void;
  onLogout: () => void;
}

export function Header({ session, onSwitch, onReset, onLogout }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const close = () => { setOpen(false); setConfirmReset(false); };

  return (
    <header className="glass pt-safe sticky top-0 z-30 border-x-0 border-t-0 bg-black/60">
      <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-icon.png" alt="" width={28} height={28} className="h-7 w-7 rounded-md" />
          <span className="text-sm font-semibold tracking-tight text-stone-100">zip2git</span>
        </div>
        {session.authenticated && (
          <button onClick={() => setOpen(true)} aria-label="Settings" className="flex h-11 items-center gap-2 rounded-xl px-2 text-stone-400 active:bg-white/5">
            {session.avatarUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={session.avatarUrl} alt="" width={28} height={28} referrerPolicy="no-referrer" className="h-7 w-7 rounded-full border border-white/15" />
            )}
            <span className="max-w-[7rem] truncate text-xs">{session.login}</span>
            <GearIcon />
          </button>
        )}
      </div>

      <Sheet open={open} onClose={close} title="Settings">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-stone-100">Settings</h2>
            <p className="mt-1 text-sm text-stone-400">
              Signed in as <span className="text-stone-200">{session.login}</span> via {session.method === "oauth" ? "GitHub login" : "access token"}.
            </p>
          </div>

          {!confirmReset ? (
            <div className="space-y-2">
              <Button variant="ghost" className="w-full justify-start" onClick={() => { close(); onSwitch(); }}>Switch sign-in method</Button>
              <Button variant="ghost" className="w-full justify-start" onClick={() => setConfirmReset(true)}>Reset Zip2Git</Button>
              <Button variant="danger" className="w-full justify-start" onClick={() => { close(); onLogout(); }}>Log out</Button>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-crimson/40 bg-crimson/5 p-3">
              <p className="text-sm text-stone-300">Reset logs you out, discards the loaded ZIP and clears everything Zip2Git remembered on this device.</p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={() => setConfirmReset(false)}>Keep</Button>
                <Button variant="danger" className="flex-1" onClick={() => { close(); onReset(); }}>Reset</Button>
              </div>
            </div>
          )}
        </div>
      </Sheet>
    </header>
  );
}
