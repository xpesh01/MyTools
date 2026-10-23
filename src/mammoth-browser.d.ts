declare module 'mammoth/mammoth.browser' {
  const mammoth: {
    convertToHtml: (
      input: { arrayBuffer: ArrayBuffer },
      options?: { convertImage?: unknown; styleMap?: string[] },
    ) => Promise<{ value: string; messages: { type: string; message: string }[] }>
    images: {
      imgElement: (convert: (image: unknown) => Promise<{ src: string }>) => unknown
    }
  }

  export default mammoth
}
