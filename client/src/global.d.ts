interface Window {
  Telegram?: {
    WebApp?: {
      initData?: string;
      ready: () => void;
      [key: string]: any;
    };
  };
}
