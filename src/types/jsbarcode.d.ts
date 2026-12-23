declare module 'jsbarcode' {
  interface JsBarcodeOptions {
    format?: string;
    width?: number;
    height?: number;
    displayValue?: boolean;
    fontSize?: number;
    font?: string;
    textMargin?: number;
    margin?: number;
    background?: string;
    lineColor?: string;
    valid?: (valid: boolean) => void;
  }

  function JsBarcode(element: Element | string, data: string, options?: JsBarcodeOptions): void;
  export default JsBarcode;
}
