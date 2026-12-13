import { basename } from "node:path";

export type InboundFile = {
  fileId: string;
  kind: string;
  name: string;
  size?: number;
  mime?: string;
  duration?: number;
};

export function safeAttachmentName(value: string): string {
  const name = basename(value.replace(/\\/g, "/")).replace(/[\x00-\x1f\x7f]/g, "_").replace(/^\.+/, "").slice(0, 140);
  return name || "attachment.bin";
}

export function collectInboundFiles(message: any): InboundFile[] {
  const files: InboundFile[] = [];
  const add = (file: any, kind: string, fallback: string) => {
    if (file?.file_id) files.push({ fileId: file.file_id, kind, name: safeAttachmentName(file.file_name || fallback), size: file.file_size, mime: file.mime_type, duration: file.duration });
  };
  if (message.photo?.length) {
    const photo = [...message.photo].sort((a: any, b: any) => (b.width * b.height) - (a.width * a.height))[0];
    add(photo, "photo", "photo.jpg");
  }
  if (message.animation) add(message.animation, "animation", "animation.mp4");
  else if (message.document) add(message.document, "document", "document.bin");
  for (const [field, fallback] of [["video", "video.mp4"], ["video_note", "video-note.mp4"], ["voice", "voice.ogg"], ["audio", "audio.mp3"]]) add(message[field], field, fallback);
  if (message.sticker) {
    const sticker = message.sticker;
    add(sticker, "sticker", sticker.is_animated ? "sticker.tgs" : sticker.is_video ? "sticker.webm" : "sticker.webp");
  }
  return files;
}

export function isNativeImage(bytes: Buffer): boolean {
  return (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    || (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
}

export function inlineTelegramContext(message: any): string {
  const parts: string[] = [];
  const reply = message.reply_to_message;
  if (reply) {
    const quoted = message.quote?.text ?? reply.text ?? reply.caption;
    parts.push(`Ответ на сообщение${quoted ? ":\n" + String(quoted).slice(0, 12000) : " с вложением"}`);
  }
  if (message.forward_origin || message.forward_date) parts.push("Пользователь переслал это сообщение из другого чата.");
  for (const source of [message, reply].filter(Boolean)) {
    for (const entity of [...(source.entities ?? []), ...(source.caption_entities ?? [])]) {
      if (entity.type === "text_link" && typeof entity.url === "string") parts.push("Ссылка из сообщения: " + entity.url.slice(0, 4096));
    }
  }
  if (message.contact) parts.push("Контакт: " + JSON.stringify({ first_name: message.contact.first_name, last_name: message.contact.last_name, phone_number: message.contact.phone_number }).slice(0, 8000));
  if (message.location) parts.push("Геопозиция: " + JSON.stringify({ latitude: message.location.latitude, longitude: message.location.longitude }));
  if (message.venue) parts.push("Место: " + JSON.stringify({ title: message.venue.title, address: message.venue.address }));
  if (message.poll) parts.push("Опрос: " + JSON.stringify({ question: message.poll.question, options: message.poll.options?.map((option: any) => option.text) }).slice(0, 12000));
  if (message.dice) parts.push("Игровое сообщение: " + JSON.stringify({ emoji: message.dice.emoji, value: message.dice.value }));
  return parts.join("\n\n");
}
