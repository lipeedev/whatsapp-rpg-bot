import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import Logger from "@whiskeysockets/baileys/lib/Utils/logger";
import { botConfig } from "./structures";
import { Boom } from "@hapi/boom";

export async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState("./cache");

  // fetchLatestWaWebVersion raspa a revisão real atual do ://whatsapp.com (diferente de fetchLatestBaileysVersion)
  const { version, isLatest, error } = await fetchLatestWaWebVersion({});
  console.log(">>> WA VERSION:", version, "| isLatest:", isLatest, "| error:", error);

  const logger = Logger.child({});
  logger.level = "error";

  const client = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger,
    browser: Browsers.ubuntu("Chrome"),
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    markOnlineOnConnect: false,
  });

  let pairingCodeRequested = false;

  client.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr && !state.creds.registered && !pairingCodeRequested) {
      pairingCodeRequested = true;
      try {
        const cleanNumber = botConfig.number.replace(/\D/g, "");
        const code = await client.requestPairingCode(cleanNumber);
        console.log(">>> CODE:", code);
      } catch (err) {
        console.error("[CLIENT] Erro ao pedir pairing code:", err);
        pairingCodeRequested = false;
      }
    }

    if (connection === "close") {
      const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
      console.log(`[CLIENT] disconnected ❌ (Status: ${statusCode})`);
    } else if (connection === "open") {
      console.log("[CLIENT] connected ✅");
    }
  });

  client.ev.on("creds.update", saveCreds);

  return { client };
}

