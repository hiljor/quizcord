import { getRequestConfig } from "next-intl/server";

// English only for now (ADR-017). Adding a language = adding a messages file and picking the locale here.
export default getRequestConfig(async () => {
  const locale = "en";
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
