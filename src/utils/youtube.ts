import fs from "fs";
import os from "os";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import { yt } from "../structures/"
import { VideoInfo } from "youtubei.js/dist/src/parser/youtube";

const execAsync = promisify(exec);


function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatYoutubeCaption(info: VideoInfo): string {
  const { title, author, duration, view_count, like_count } = info.basic_info;

  const views = (view_count ?? 0).toLocaleString("pt-BR");
  const likes = (like_count ?? 0).toLocaleString("pt-BR");
  const time = formatDuration(duration ?? 0);
  const published = info.primary_info?.published?.text;

  const lines = [
    `🎬 *${title || "Sem título"}*`,
    ``,
    `> 👤 *Canal:* ${author || "Desconhecido"}`,
    `> ⏱️ *Duração:* \`${time}\``,
    `> 👁️ *Views:* \`${views}\``,
    `> 👍 *Likes:* \`${likes}\``,
  ];

  if (published) {
    lines.push(`> 📅 *Publicado:* ${published}`);
  }


  return lines.join("\n");
}


export async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export async function getYoutubeMp4Buffer(videoId: string) {
  for (const client of ["IOS", "ANDROID", "TV_EMBEDDED"] as const) {
    try {
      const info = await yt.getInfo(videoId, { client });
      const caption = formatYoutubeCaption(info)
      const stream = await info.download({
        type: "video+audio",
        quality: "360p",
        format: "mp4",
      });
      const buffer = await streamToBuffer(stream);
      return { buffer, info, caption }
    } catch {
    }
  }

  const info = await yt.getInfo(videoId);
  const caption = formatYoutubeCaption(info)
  const tmpId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const tmpDir = os.tmpdir();
  const videoPath = path.join(tmpDir, `${tmpId}_v.mp4`);
  const audioPath = path.join(tmpDir, `${tmpId}_a.m4a`);
  const outPath = path.join(tmpDir, `${tmpId}_out.mp4`);

  try {
    const [videoStream, audioStream] = await Promise.all([
      info.download({ type: "video", quality: "360p", format: "mp4" }),
      info.download({ type: "audio", quality: "best", format: "mp4" }),
    ]);

    const [videoBuf, audioBuf] = await Promise.all([
      streamToBuffer(videoStream),
      streamToBuffer(audioStream),
    ]);

    fs.writeFileSync(videoPath, videoBuf);
    fs.writeFileSync(audioPath, audioBuf);

    await execAsync(`ffmpeg -y -i "${videoPath}" -i "${audioPath}" -c copy "${outPath}"`);
    return { buffer: fs.readFileSync(outPath), info, caption }
  } finally {
    [videoPath, audioPath, outPath].forEach((file) => {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    });
  }
}

