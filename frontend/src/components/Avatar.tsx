import { avatarColors } from "../lib/avatarPalette";

const sizes = {
  xs: "size-avatar-xs text-[10px]",
  sm: "size-avatar-sm text-[12px]",
  md: "size-avatar-md text-[14px]",
  lg: "size-avatar-lg text-[16px]",
} as const;

function initialsOf(name: string): string {
  const [first = "", second] = name
    .trim()
    .split(/[\s_.-]+/)
    .filter(Boolean);
  const letters = second === undefined ? first.slice(0, 2) : first.charAt(0) + second.charAt(0);
  return letters.toUpperCase();
}

interface AvatarProps {
  seed: string;
  name: string;
  shape?: "round" | "square";
  size?: keyof typeof sizes;
}

export function Avatar({ seed, name, shape = "round", size = "lg" }: AvatarProps) {
  const radius =
    shape === "round" ? "rounded-full" : size === "lg" ? "rounded-[14px]" : "rounded-md";
  return (
    <div
      aria-hidden="true"
      className={`flex flex-none items-center justify-center font-heading font-semibold tracking-[0.02em] ${sizes[size]} ${radius} ${avatarColors(seed)}`}
    >
      {initialsOf(name)}
    </div>
  );
}
