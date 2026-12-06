import re

FARE_PATTERN = re.compile(
    r"(?:₹|rs\.?|inr)\s*(\d+(?:\.\d{1,2})?)|"
    r"(\d+(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|inr|ரூபாய்|रुपये|रुपए|రూపాయలు)",
    re.IGNORECASE,
)
NUMBER_PATTERN = re.compile(r"\d+(?:\.\d+)?")


def extract_numbers(text: str) -> list[str]:
    """Return all numeric tokens in order of appearance."""
    return NUMBER_PATTERN.findall(text)


def extract_fare_amounts(text: str) -> list[float]:
    """Extract currency/fare amounts mentioned in student or driver utterances."""
    amounts: list[float] = []
    for match in FARE_PATTERN.finditer(text):
        raw = match.group(1) or match.group(2)
        if raw:
            try:
                val = float(raw)
                if 0 < val <= 50000 and val not in amounts:
                    amounts.append(val)
            except ValueError:
                continue

    # If no explicit currency word was present, check standalone integer likely representing fare (e.g. "250")
    if not amounts:
        stripped = text.strip()
        if re.fullmatch(r"\d{2,4}", stripped):
            val = float(stripped)
            if 10 <= val <= 50000:
                amounts.append(val)

    return amounts


def ensure_numbers_preserved(source_text: str, translated_text: str) -> tuple[str, list[str]]:
    """Ensure every number present in source_text remains intact in translated_text."""
    source_nums = extract_numbers(source_text)
    if not source_nums:
        return translated_text, []

    missing = [num for num in source_nums if num not in translated_text]
    if missing:
        suffix = f" ({', '.join(missing)})"
        return f"{translated_text.rstrip()}{suffix}", source_nums
    return translated_text, source_nums
