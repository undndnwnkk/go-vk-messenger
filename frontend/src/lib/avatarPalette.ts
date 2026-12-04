const palette = [
  { avatar: "bg-av1-bg text-av1-fg", name: "text-av1-fg" },
  { avatar: "bg-av2-bg text-av2-fg", name: "text-av2-fg" },
  { avatar: "bg-av3-bg text-av3-fg", name: "text-av3-fg" },
  { avatar: "bg-av4-bg text-av4-fg", name: "text-av4-fg" },
  { avatar: "bg-av5-bg text-av5-fg", name: "text-av5-fg" },
  { avatar: "bg-av6-bg text-av6-fg", name: "text-av6-fg" },
] as const;

function paletteFor(seed: string) {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return palette[hash % palette.length] ?? palette[0];
}

export function avatarColors(seed: string): string {
  return paletteFor(seed).avatar;
}

export function nameColor(seed: string): string {
  return paletteFor(seed).name;
}
