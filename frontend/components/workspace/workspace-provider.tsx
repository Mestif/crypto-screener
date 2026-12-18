"use client";
import { useLayoutEffect, useState } from "react";
import { ScalpWorkspace } from "./scalp-workspace";

export function WorkspaceProvider() {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => setReady(true), []);
  return ready ? <ScalpWorkspace /> : null;
}
