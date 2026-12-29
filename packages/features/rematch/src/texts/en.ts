import type { Texts } from './es';

export const en: Texts = {
  unsupported: "This game doesn't support rematches",
  setting: {
    title: 'Rematches',
    label: 'Rematches with beaten Trainers',
    help: "When you talk to a Trainer or Gym Leader you've already beaten, you're asked if you want to battle again. They use the same team as before and give Exp. Points and money.",
  },
  question: {
    title: 'Battle again?',
    trainer: "You've already beaten this Trainer. They use the same team as before.",
    leader: "You've already beaten this Gym Leader. They use the same team as before: you earn Exp. Points and money, but neither the Badge nor the TM again.",
    no: 'Not now',
    yes: 'Battle',
  },
};
