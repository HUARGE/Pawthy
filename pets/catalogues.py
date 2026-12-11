from zoneinfo import ZoneInfo

CLINIC_TZ = ZoneInfo("Europe/Istanbul")
LIFE_STAGES = {
    "CAT": ("KITTEN", "YOUNG_ADULT", "MATURE_ADULT", "SENIOR"),
    "DOG": ("PUPPY", "YOUNG_ADULT", "MATURE_ADULT", "SENIOR"),
    "OTHER": ("JUVENILE", "YOUNG_ADULT", "ADULT", "SENIOR"),
}
SPECIES = [
    {"code": "CAT", "display_name": "Cat", "supports_predefined_vaccines": True},
    {"code": "DOG", "display_name": "Dog", "supports_predefined_vaccines": True},
    {"code": "OTHER", "display_name": "Other", "supports_predefined_vaccines": False},
]
SYMPTOM_GROUPS = {
    "DIGESTIVE": ("VOMITING", "DIARRHEA", "DIGESTIVE_OTHER"),
    "EATING_DRINKING": ("REDUCED_APPETITE", "INCREASED_THIRST", "REDUCED_WATER_INTAKE", "EATING_DRINKING_OTHER"),
    "ENERGY_BEHAVIOR": ("LETHARGY", "UNUSUAL_BEHAVIOR", "ENERGY_BEHAVIOR_OTHER"),
    "SKIN_PHYSICAL": ("ITCHING", "SWELLING", "SKIN_PHYSICAL_OTHER"),
    "OTHER": ("OTHER_OTHER",),
}
SYMPTOMS = [
    {"category": category, "code": code,
     "display_name": "Other" if code.endswith("_OTHER") else code.replace("_", " ").capitalize()}
    for category, codes in SYMPTOM_GROUPS.items() for code in codes
]
