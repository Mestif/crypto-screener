export type AlertNotificationOptions = {
  title?: string;
  body: string;
};

export function notifyAppAlert({ title = "CryptoWatcher", body }: AlertNotificationOptions) {
  playAlertSound();
  postNativeStatusAlert(body);
  postNativeNotification(body);
  postBrowserNotification(title, body);
}

function postBrowserNotification(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return;
  }

  if (Notification.permission === "granted") {
    new Notification(title, { body });
    return;
  }

  if (Notification.permission !== "denied") {
    void Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        new Notification(title, { body });
      }
    });
  }
}

function postNativeNotification(message: string) {
  postNativeMessage(message);
}

export type NativeStatusPrice = string | { value?: string; direction?: "up" | "down" };

export function postNativeStatusBar(payload: { prices?: { BTC?: NativeStatusPrice; ETH?: NativeStatusPrice; SOL?: NativeStatusPrice }; alert?: string | null }) {
  postNativeMessage({
    type: "status",
    prices: payload.prices ?? {},
    alert: payload.alert ?? null
  });
}

export function postNativeStatusAlert(body: string) {
  postNativeMessage({ type: "alert", body });
}

export function clearNativeStatusAlert() {
  postNativeMessage({ type: "clearAlert" });
}

function postNativeMessage(message: string | Record<string, unknown>) {
  if (typeof window === "undefined") {
    return;
  }

  const nativeNotify = (window as Window & {
    webkit?: {
      messageHandlers?: {
        nativeNotify?: {
          postMessage: (message: string | Record<string, unknown>) => void;
        };
      };
    };
  }).webkit?.messageHandlers?.nativeNotify;

  try {
    nativeNotify?.postMessage(message);
  } catch {
    // Native notification bridge exists only in the packaged macOS app.
  }
}

export function playAlertSound(selectedSound?: string) {
  if (typeof window === "undefined") {
    return;
  }

  const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) {
    return;
  }

  try {
    const context = new AudioContextClass();
    const sound = selectedSound ?? window.localStorage.getItem("screener.alert.sound.v1") ?? "ping";
    if (sound === "bell") {
      playTone(context, 660, 0, 0.3, "triangle", 0.24);
      playTone(context, 990, 0.02, 0.24, "sine", 0.2);
    } else if (sound === "double") {
      playTone(context, 880, 0, 0.14, "sine", 0.24);
      playTone(context, 1175, 0.16, 0.18, "sine", 0.24);
    } else if (sound === "soft") {
      playTone(context, 523, 0, 0.34, "sine", 0.16);
    } else if (sound === "siren") {
      playTone(context, 520, 0, 0.32, "sawtooth", 0.2, 1040);
      playTone(context, 1040, 0.34, 0.3, "sawtooth", 0.2, 620);
    } else if (sound === "pulse") {
      playTone(context, 740, 0, 0.09, "square", 0.22);
      playTone(context, 740, 0.13, 0.09, "square", 0.22);
      playTone(context, 740, 0.26, 0.11, "square", 0.22);
    } else if (sound === "chime") {
      playTone(context, 784, 0, 0.28, "sine", 0.18);
      playTone(context, 1175, 0.08, 0.42, "sine", 0.14);
      playTone(context, 1568, 0.16, 0.35, "sine", 0.12);
    } else if (sound === "alarm") {
      playTone(context, 440, 0, 0.18, "square", 0.22);
      playTone(context, 880, 0.18, 0.2, "square", 0.22);
      playTone(context, 440, 0.4, 0.18, "square", 0.22);
    } else if (sound === "sharp") {
      playTone(context, 1320, 0, 0.1, "triangle", 0.26);
      playTone(context, 1760, 0.07, 0.12, "triangle", 0.22);
    } else if (sound === "tick") {
      playTone(context, 1400, 0, 0.045, "square", 0.28);
      playTone(context, 2100, 0.035, 0.05, "triangle", 0.18);
    } else if (sound === "glass") {
      playTone(context, 1046, 0, 0.24, "sine", 0.16);
      playTone(context, 1568, 0.03, 0.34, "sine", 0.14);
      playTone(context, 2093, 0.08, 0.26, "triangle", 0.1);
    } else if (sound === "sonar") {
      playTone(context, 740, 0, 0.22, "sine", 0.24);
      playTone(context, 740, 0.34, 0.22, "sine", 0.16);
      playTone(context, 740, 0.68, 0.22, "sine", 0.1);
    } else if (sound === "beacon") {
      playTone(context, 988, 0, 0.16, "triangle", 0.22);
      playTone(context, 1318, 0.12, 0.16, "triangle", 0.2);
      playTone(context, 988, 0.36, 0.16, "triangle", 0.2);
      playTone(context, 1318, 0.48, 0.16, "triangle", 0.18);
    } else if (sound === "cascade") {
      playTone(context, 1760, 0, 0.12, "sine", 0.2);
      playTone(context, 1397, 0.1, 0.12, "sine", 0.19);
      playTone(context, 1175, 0.2, 0.12, "sine", 0.18);
      playTone(context, 880, 0.3, 0.18, "sine", 0.17);
    } else if (sound === "urgent") {
      playTone(context, 620, 0, 0.11, "square", 0.26);
      playTone(context, 1240, 0.1, 0.11, "square", 0.26);
      playTone(context, 620, 0.2, 0.11, "square", 0.26);
      playTone(context, 1240, 0.3, 0.16, "square", 0.24);
    } else if (sound === "deep") {
      playTone(context, 220, 0, 0.36, "sine", 0.3, 330);
      playTone(context, 440, 0.04, 0.28, "triangle", 0.16);
    } else if (sound === "notify") {
      playTone(context, 659, 0, 0.12, "sine", 0.22);
      playTone(context, 880, 0.1, 0.14, "sine", 0.22);
      playTone(context, 1318, 0.22, 0.22, "sine", 0.18);
    } else {
      playTone(context, 880, 0, 0.24, "sine", 0.26, 1320);
    }
    window.setTimeout(() => void context.close(), 1200);
  } catch {
    // Audio may be blocked by the OS/browser until user interaction.
  }
}

function playTone(
  context: AudioContext,
  frequency: number,
  delay: number,
  duration: number,
  type: OscillatorType,
  volume = 0.24,
  endFrequency?: number
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}
