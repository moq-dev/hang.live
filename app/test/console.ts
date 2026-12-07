// Chromium reports GL errors as WebGL console messages, and the canvas logs a throwing frame.
// Driver performance notes, such as macOS's ReadPixels stall when uploading a video frame,
// share the WebGL prefix but report no error.
export function isRenderError(text: string): boolean {
	return /WebGL|render error/.test(text) && !/GL Driver Message \([^,]+, Performance,/.test(text);
}
