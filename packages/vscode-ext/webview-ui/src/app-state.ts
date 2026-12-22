import type { OutboundMessage } from "./bridge.js";

export type BridgeSend = (message: OutboundMessage) => void;

export type { OutboundMessage };