import { clans } from "./vtm.ts";
const profiles: Record<string, string> = {
  "Banu Haqim":
    "Judges torn between personal codes and a dangerous appetite for vampire blood. What crime would you refuse to forgive?",
  Brujah:
    "Rebels with a short fuse. You can inspire a crowd or break down a door, but anger can decide which happens first.",
  Gangrel:
    "Survivors who feel at home beyond the city limits. Frenzy can leave your animal nature visible.",
  Hecata:
    "A family of necromancers who deal in ghosts and inherited debts. Feeding hurts your victims.",
  Lasombra:
    "Ambitious manipulators who command shadows. Mirrors and recording devices can betray your nature.",
  Malkavian:
    "Seers whose insights can be difficult to separate from their own perceptions. Who believes your warnings?",
  Ministry:
    "Tempt others to break their taboos. Bright light makes it harder to work your charms.",
  Nosferatu:
    "Vampires whose Embrace visibly disfigures them. Many become spies and information brokers. You can slip past witnesses, listen through animals or use brute force when a secret gets you cornered.",
  Ravnos:
    "Restless tricksters who survive by misdirection. Sleeping in the same place repeatedly can put you in danger.",
  Salubri:
    "Rare, hunted vampires with a third eye. Your blood tempts other vampires, even those you help.",
  Toreador:
    "Artists and patrons drawn to beauty. A captivating performance can hold your attention at the worst possible moment.",
  Tremere:
    "Blood sorcerers whose old hierarchy has fractured. Who taught you magic, and what do you owe them?",
  Tzimisce:
    "Possessive rulers who reshape flesh and guard what they consider theirs. What must surround you while you sleep?",
  Ventrue:
    "Commanding leaders with selective feeding tastes. Decide whose blood you can stomach.",
  Caitiff:
    "A vampire without a recognized clan. You can choose any two starting Disciplines, but have no clan network to fall back on.",
};
export const clanRules = Object.fromEntries(
  Object.entries(clans).map(([name, list]) => [
    name,
    profiles[name] + " Starting Disciplines · " + list.join(", "),
  ]),
);
export const predatorRules: Record<string, string> = {
  Alleycat:
    "Overpower prey by force. Who notices the injuries you leave behind?",
  Bagger:
    "Obtain stored blood through suppliers or theft. Where do you get a reliable supply?",
  "Blood Leech":
    "Feed on other vampires. Each hunt risks making a powerful enemy.",
  Cleaver: "Feed within a household you maintain while concealing your nature.",
  Consensualist:
    "Seek willing donors. How do you ask without revealing too much?",
  Farmer:
    "Feed on animals. Consider where you can hunt without attracting attention.",
  Osiris: "Cultivate followers who offer you blood out of devotion.",
  Sandman: "Seek sleeping victims and leave before they wake.",
  "Scene Queen": "Hunt within a subculture where your reputation opens doors.",
  Siren: "Use attraction and intimacy to get close enough to feed.",
};
export const disciplineRules: Record<string, string> = {
  Animalism:
    "Sense and influence animals and the Beast. Imagine sending rats to scout a building.",
  Auspex: "Sharpen perception and uncover what ordinary senses miss.",
  "Blood Sorcery":
    "Shape the power of vitae through supernatural techniques and rituals.",
  Celerity: "Move and react with supernatural speed.",
  Dominate: "Issue supernatural commands and interfere with memories.",
  Fortitude: "Resist harm and pressure that would overwhelm a mortal.",
  Obfuscate: "Escape attention and obscure your presence.",
  Oblivion: "Reach into darkness and the realm of the dead.",
  Potence: "Apply supernatural strength to obstacles and enemies.",
  Presence: "Influence emotions through fascination, awe or fear.",
  Protean: "Reshape your body to hunt, hide or survive.",
};
