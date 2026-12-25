/*
 * Minimal className combiner: clsx for conditionals + tailwind-merge so caller
 * overrides win without duplicating Tailwind utilities.
 */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
