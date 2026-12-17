// The emulator uses a forwarded local API. Store builds must name a real origin.
module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE === 'production' || process.env.VRHUB_RELEASE === '1') {
    const raw = process.env.EXPO_PUBLIC_VRHUB_API;
    const url = URL.parse(raw);
    if (!url || url.protocol !== 'https:' || !url.hostname.includes('.') ||
        /(^|\.)(localhost|local|invalid|test|example)$|^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/i.test(url.hostname) ||
        url.username || url.password || raw !== url.origin) {
      throw new Error('Set EXPO_PUBLIC_VRHUB_API to the deployed HTTPS origin without a trailing slash before building a release.');
    }
  }
  return config;
};
