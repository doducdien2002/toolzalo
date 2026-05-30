export class PhoneScanLogic {
  static phoneRegex = /(?<!\d)(?:(?:0|84|\+84)[.\-\s]*)?[35789](?:[.\-\s]*\d){8}(?!\d)/g;

  static normalizeContent(content = "") {
    return String(content || "")
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
      .replace(/\[DOT\]|\(DOT\)/gi, ".")
      .replace(/\[SPACE\]/gi, " ");
  }

  static normalizePhone(value = "") {
    let phone = String(value || "").replace(/[^\d]/g, "");

    if (phone.startsWith("84") && phone.length === 11) {
      phone = `0${phone.slice(2)}`;
    }

    if (/^[35789]\d{8}$/.test(phone)) {
      phone = `0${phone}`;
    }

    if (!/^0[35789]\d{8}$/.test(phone)) return "";
    return phone;
  }

  static extractAllSdt(content = "", options = {}) {
    const filterDuplicate = options.filterDuplicate !== false;
    const existing = new Set((options.existing || []).map((item) => String(item).trim()).filter(Boolean));
    const seen = new Set(existing);
    const phones = [];
    const duplicates = [];
    const normalizedContent = PhoneScanLogic.normalizeContent(content);
    const matches = normalizedContent.matchAll(PhoneScanLogic.phoneRegex);

    for (const match of matches) {
      const phone = PhoneScanLogic.normalizePhone(match[0]);
      if (!phone) continue;

      const isNew = !seen.has(phone);
      if (isNew) seen.add(phone);

      if (!filterDuplicate || isNew) {
        phones.push(phone);
      } else {
        duplicates.push(phone);
      }
    }

    return {
      phones,
      duplicates,
      total: phones.length,
      duplicateCount: duplicates.length,
    };
  }

  static parseCount(input = "", type = "like") {
    try {
      const text = String(input || "").replace(/\n|\r/g, " ");
      let hint = "0";

      if (type === "like") {
        hint = text.match(/\|HINT_LIKE:(.*?)\|HINT_CMT:/i)?.[1] || "0";
      } else {
        hint = text.match(/\|HINT_CMT:(.*)/i)?.[1] || "0";
      }

      const count = hint.match(/(\d+[\d,.]*[KkMm]?)/i)?.[1] || "0";
      const digitsOnly = count.replace(/[^\d]/g, "");
      return digitsOnly.length >= 7 ? "0" : count;
    } catch {
      return "0";
    }
  }

  static convertShortToLong(value = "") {
    try {
      let raw = String(value || "").trim().toLowerCase().replace(",", ".");
      if (!raw || raw === "0") return 0;

      let multiplier = 1;
      if (raw.endsWith("k")) {
        multiplier = 1000;
        raw = raw.replace("k", "");
      } else if (raw.endsWith("m")) {
        multiplier = 1000000;
        raw = raw.replace("m", "");
      }

      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) ? Math.trunc(parsed * multiplier) : 0;
    } catch {
      return 0;
    }
  }

  static splitRoundRobin(items = [], buckets = []) {
    const result = new Map();
    buckets.forEach((bucket) => result.set(bucket, []));
    if (!buckets.length) return result;

    items.forEach((item, index) => {
      result.get(buckets[index % buckets.length]).push(item);
    });

    return result;
  }
}
