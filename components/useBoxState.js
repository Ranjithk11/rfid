"use client";

import { useEffect, useState } from "react";

function reduce(previous, message) {
  if (message.type === "snapshot") return message.state;
  if (message.type === "update") return { ...(previous || {}), ...message.patch };
  return previous;
}

export default function useBoxState() {
  const [state, setState] = useState(null);
  const [wsStatus, setWsStatus] = useState("connecting");

  useEffect(() => {
    let socket;
    let closed = false;
    let timer;
    let poll;
    let fallback;

    const stopPoll = () => {
      clearInterval(poll);
      poll = null;
    };

    const startPoll = () => {
      if (poll || closed) return;
      const pull = async () => {
        try {
          const response = await fetch("/api/status", { cache: "no-store" });
          if (!response.ok) return;
          setState(await response.json());
          setWsStatus((current) => (current === "live" ? current : "live"));
        } catch {
          setWsStatus("reconnecting");
        }
      };
      pull();
      poll = setInterval(pull, 700);
    };

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socket.onopen = () => {
        setWsStatus("live");
        stopPoll();
      };
      socket.onmessage = (event) => {
        try {
          setState((current) => reduce(current, JSON.parse(event.data)));
        } catch {
          // Ignore a malformed socket frame and keep the last good screen.
        }
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (closed) return;
        setWsStatus("reconnecting");
        startPoll();
        timer = setTimeout(connect, 1000);
      };
    };

    connect();
    fallback = setTimeout(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN) startPoll();
    }, 1200);

    return () => {
      closed = true;
      clearTimeout(timer);
      clearTimeout(fallback);
      stopPoll();
      socket?.close();
    };
  }, []);

  return { state, wsStatus };
}
