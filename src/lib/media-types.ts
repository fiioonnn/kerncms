/* Which media files are videos and which can be edited. Shared by server and client. */

const VIDEO = /\.(mp4|webm)$/i;
const IMAGE = /\.(jpe?g|png|webp|avif|gif|svg)$/i;
const EDITABLE = /\.(jpe?g|png|webp|avif|mp4|webm)$/i;

/** Works for file names and stored values, including URLs with a query. */
const bare = (name: string) => name.split(/[?#]/)[0];

export const isVideoFile = (name: string) => VIDEO.test(bare(name));
export const isImageFile = (name: string) => IMAGE.test(bare(name));
export const isEditableMedia = (name: string) => EDITABLE.test(bare(name));

/** Noun for messages: "Video „x.mp4“ hochgeladen". */
export const mediaNoun = (name: string) => (isVideoFile(name) ? "Video" : isImageFile(name) ? "Bild" : "Datei");
