from dataclasses import dataclass


@dataclass(frozen=True)
class FallbackPhrase:
    keywords: tuple[str, ...]
    translations: dict[str, str]
    tamil_phonetic: str | None = None


DEMO_PHRASES: tuple[FallbackPhrase, ...] = (
    FallbackPhrase(
        keywords=("chennai central", "station", "airport", "egmore", "bus stand"),
        translations={
            "Tamil": "அண்ணா, நான் சென்னை சென்ட்ரல் ரயில் நிலையத்திற்குப் போகிறேன்.",
            "English": "I am going to Chennai Central / the station.",
            "Hindi": "मुझे चेन्नई सेंट्रल / स्टेशन जाना है।",
            "Telugu": "నేను చెన్నై సెன்ட்ரల్ / స్టేషన్‌కు వెళ్తున్నాను.",
        },
        tamil_phonetic="Anna, naan Chennai Central rail nilaiyatthirkup pogiren.",
    ),
    FallbackPhrase(
        keywords=("saveetha", "college", "hostel", "anna university", "guindy"),
        translations={
            "Tamil": "அண்ணா, தயவுசெய்து என்னை என் கல்லூரிக்கு அழைத்துச் செல்லுங்கள்.",
            "English": "Please take me to my college / hostel.",
            "Hindi": "कृपया मुझे मेरे कॉलेज / हॉस्टल तक ले चलिए।",
            "Telugu": "దయచేసి నన్ను నా కాలేజీ / హాస్టల్‌కు తీసుకెళ్లండి.",
        },
        tamil_phonetic="Anna, thayavuseithu ennai en kalloorikku azhaithu sellungal.",
    ),
    FallbackPhrase(
        keywords=("how much", "fare", "cost", "price", "charge", "ரூபாய்", "250", "155", "amount"),
        translations={
            "Tamil": "அண்ணா, கட்டணம் எவ்வளவு ஆகும்?",
            "English": "Driver quoted an amount; compare it calmly with the fare estimator.",
            "Hindi": "ड्राइवर ने किराया बताया है; कृपया अनुमानित किराये से तुलना करें।",
            "Telugu": "డ్రైవర్ ఛార్జీ చెప్పారు; దయచేసి అంచనా ఛార్జీతో పోల్చండి.",
        },
        tamil_phonetic="Anna, kattanam evvalavu aagum?",
    ),
    FallbackPhrase(
        keywords=("meter", "மீட்டர்"),
        translations={
            "Tamil": "தயவுசெய்து மீட்டர் போட்டு வாருங்கள்.",
            "English": "Driver mentioned going by auto meter.",
            "Hindi": "ड्राइवर मीटर के बारे में बात कर रहे हैं।",
            "Telugu": "డ్రైవర్ మీటర్ గురించి మాట్లాడుతున్నారు.",
        },
        tamil_phonetic="Thayavuseithu meter pottu vaarungal.",
    ),
    FallbackPhrase(
        keywords=("wait", "minute", "காத்திரு"),
        translations={
            "Tamil": "தயவுசெய்து ஒரு நிமிடம் காத்திருங்கள்.",
            "English": "Please wait for a minute.",
            "Hindi": "कृपया एक मिनट रुकिए।",
            "Telugu": "దయచేసి ఒక నిమిషం ఆగండి.",
        },
        tamil_phonetic="Thayavuseithu oru nimidam kaatthirungal.",
    ),
    FallbackPhrase(
        keywords=("stop", "here", "நிறுத்து", "நில்லுங்கள்"),
        translations={
            "Tamil": "தயவுசெய்து இங்கே நிறுத்துங்கள்.",
            "English": "Please stop right here.",
            "Hindi": "कृपया यहीं रोकिए।",
            "Telugu": "దయచేసి ఇక్కడే ఆపండి.",
        },
        tamil_phonetic="Thayavuseithu inge nirutthungal.",
    ),
    FallbackPhrase(
        keywords=("change", "சில்லறை"),
        translations={
            "Tamil": "உங்களிடம் சில்லறை இருக்கிறதா?",
            "English": "Do you have change?",
            "Hindi": "क्या आपके पास छुट्टे पैसे हैं?",
            "Telugu": "మీ దగ్గర చిల్లర ఉందా?",
        },
        tamil_phonetic="Ungalidam sillarai irukkiradhaa?",
    ),
    FallbackPhrase(
        keywords=("understand tamil", "புரியாது"),
        translations={
            "Tamil": "எனக்குத் தமிழ் புரியாது, மன்னிக்கவும்.",
            "English": "I do not understand Tamil, sorry.",
            "Hindi": "मुझे तमिल समझ नहीं आती, माफ़ कीजिए।",
            "Telugu": "నాకు తమిళం అర్థం కాదు, క్షమించండి.",
        },
        tamil_phonetic="Enakku Tamil puriyaadhu, mannikkavum.",
    ),
    FallbackPhrase(
        keywords=("correct route", "வழிதானா"),
        translations={
            "Tamil": "இது சரியான வழிதானா?",
            "English": "Is this the correct route?",
            "Hindi": "क्या यह सही रास्ता है?",
            "Telugu": "ఇది సరైన దారేనా?",
        },
        tamil_phonetic="Idhu sariyaana vazhidhaanaa?",
    ),
    FallbackPhrase(
        keywords=("location", "drop", "take me"),
        translations={
            "Tamil": "அண்ணா, தயவுசெய்து என்னை இந்த இடத்திற்கு அழைத்துச் செல்லுங்கள்.",
            "English": "Please take me to this location.",
            "Hindi": "कृपया मुझे इस स्थान पर ले चलिए।",
            "Telugu": "దయచేసి నన్ను ఈ ప్రదేశానికి తీసుకెళ్లండి.",
        },
        tamil_phonetic="Anna, thayavuseithu ennai indha idatthirkku azhaithu sellungal.",
    ),
)


def translate_with_demo_fallback(
    *,
    text: str,
    source_language: str,
    target_language: str,
) -> tuple[str, str | None]:
    """Provide a clearly labelled offline phrasebook fallback when Gemini AI is unavailable."""
    lower = text.lower()
    for phrase in DEMO_PHRASES:
        if any(kw in lower for kw in phrase.keywords):
            translated = phrase.translations.get(target_language) or phrase.translations["English"]
            phonetic = phrase.tamil_phonetic if target_language == "Tamil" else None
            return f"[Demo Fallback] {translated}", phonetic

    return (
        f"[Demo Fallback · {source_language}→{target_language}] {text}",
        None,
    )
