import { describe, expect, it } from 'vitest';
import { slugify } from './slugify.js';

describe('slugify', () => {
  it('converts ASCII titles to lowercase hyphenated slugs', () => {
    expect(slugify('Hello World! Breaking News 2026')).toBe('hello-world-breaking-news-2026');
  });

  it('strips diacritics and maps đ/Đ to d', () => {
    expect(slugify('Đà Nẵng & Thành phố Hồ Chí Minh')).toBe('da-nang-thanh-pho-ho-chi-minh');
    expect(slugify('Đường dây điện cao thế')).toBe('duong-day-dien-cao-the');
  });

  it('maps additional non-decomposing Latin characters cleanly', () => {
    expect(slugify('Søren Kierkegaard & Æsir')).toBe('soren-kierkegaard-aesir');
    expect(slugify('Łódź Straße Þór')).toBe('lodz-strasse-thor');
  });

  it('collapses repeated separators and trims leading/trailing hyphens', () => {
    expect(slugify('  ---  Tin   mới   nhất ---  ')).toBe('tin-moi-nhat');
    expect(slugify('a///b___c...d')).toBe('a-b-c-d');
  });

  it('returns an empty string when no alphanumeric characters remain', () => {
    expect(slugify('***---***')).toBe('');
    expect(slugify('   ')).toBe('');
  });
});
