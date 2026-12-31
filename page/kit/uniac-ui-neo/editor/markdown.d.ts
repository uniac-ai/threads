import type { JSONContent } from "@tiptap/core";
export declare function read(text: string): JSONContent;
export declare function write(doc: JSONContent, stays?: (line: string) => boolean): string;
