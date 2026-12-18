"use client";
import { useCallback, useRef, useState, type SetStateAction } from "react";

export function useDrawingHistory<T>() {
  const [value, setValue] = useState<T[]>([]);
  const state = useRef<T[]>([]);
  const past = useRef<T[][]>([]);
  const future = useRef<T[][]>([]);
  const group = useRef(false);
  const captured = useRef(false);
  const write = useCallback((action: SetStateAction<T[]>) => {
    const next = typeof action === "function" ? action(state.current) : action;
    if (next === state.current) return;
    if (!group.current || !captured.current) {
      past.current = [...past.current.slice(-49), state.current];
      captured.current = true;
    }
    future.current = [];
    state.current = next;
    setValue(next);
  }, []);
  const replace = useCallback((next: T[]) => { state.current = next; past.current = []; future.current = []; setValue(next); }, []);
  return {
    value, write, replace,
    begin: () => { group.current = true; captured.current = false; },
    end: () => { group.current = false; captured.current = false; },
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
    undo: () => { const next = past.current.pop(); if (next) { future.current.push(state.current); state.current = next; setValue(next); } },
    redo: () => { const next = future.current.pop(); if (next) { past.current.push(state.current); state.current = next; setValue(next); } }
  };
}
