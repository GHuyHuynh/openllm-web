function calculateBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const pathname = window.location.pathname;

    const userPathMatch = pathname.match(/^(\/~[^\/]+\/[^\/]+)/);
    if (userPathMatch) {
      return userPathMatch[1];
    }

    if (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    ) {
      return '';
    }
  }

  return '/~huyh/openllm';
}

export const BASE_URL = calculateBaseUrl();
