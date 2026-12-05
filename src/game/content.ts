// Question bank. Human answers are written to feel like real people typing on a
// phone: specific, uneven, sometimes lazy. AI answers are written to *pass* as
// human, but each carries a subtle "tell" that is revealed after elimination,
// so every game also teaches players how to spot machine-written text.

export interface AIAnswer {
  text: string
  tell: string
}

export interface Question {
  id: string
  prompt: string
  human: string[]
  ai: AIAnswer[]
}

export const QUESTIONS: Question[] = [
  {
    id: 'breakfast',
    prompt: 'What did you have for breakfast today?',
    human: [
      'nothing lol. coffee counts right',
      'leftover jollof straight from the fridge. cold. no regrets',
      'two boiled eggs and i burnt my thumb peeling the first one',
      'a banana while running for the bus',
      'cereal but the milk was off so… dry cereal',
    ],
    ai: [
      { text: 'Just some oatmeal with berries and a drizzle of honey — simple, but it really sets the tone for the day!', tell: 'Wholesome, Instagram-perfect, and an em dash' },
      { text: 'Honestly? Toast and coffee. Nothing fancy, but sometimes the simple things hit different.', tell: 'Leans on a trendy phrase to sound casual' },
      { text: 'I had a balanced breakfast of eggs, whole-grain toast, and fresh orange juice.', tell: 'Reads like a nutrition leaflet' },
    ],
  },
  {
    id: 'ruins-day',
    prompt: "What's a small thing that instantly ruins your day?",
    human: [
      'stepping in water with socks on. game over',
      'when someone says "we need to talk" and then doesnt reply for 3 hours',
      'my charger only working at one specific angle',
      'NEPA taking light right as my phone hits 2%',
      'forgetting my headphones. the commute becomes a punishment',
    ],
    ai: [
      { text: "Probably when I spill coffee on my shirt right before an important meeting. It's such a small thing, but it can really throw off your whole mood!", tell: 'Explains why the small thing matters, unprompted' },
      { text: 'Slow Wi-Fi, a long queue, and forgetting my keys — any one of those can derail everything.', tell: 'A neat list of exactly three' },
      { text: "Rude people tbh. A little kindness goes a long way, you know?", tell: 'Ends on a greeting-card moral' },
    ],
  },
  {
    id: 'lock-screen',
    prompt: "Describe your phone's lock screen.",
    human: [
      'my cat mid-sneeze. its blurry but iconic',
      'default wallpaper, never changed it. im not a lock screen person',
      'a screenshot of a meme my sister sent in 2021',
      'me and my best friend at a wedding, she has her eyes closed',
      'black. pure black. saves battery (i think?)',
    ],
    ai: [
      { text: 'A beautiful sunset over the ocean — it reminds me to slow down and appreciate the little moments.', tell: 'Gives the wallpaper a life lesson' },
      { text: "It's a picture of mountains I took on a hiking trip. Every time I look at it, I feel calm.", tell: 'Too tidy: perfect photo, perfect feeling' },
      { text: 'lol just a random abstract gradient, nothing special haha', tell: 'Over-uses "lol" and "haha" to seem casual' },
    ],
  },
  {
    id: 'worst-gift',
    prompt: "What's the worst gift you've ever received?",
    human: [
      'a "world\'s best dad" mug. i am 19 and a woman',
      'socks with my ex\'s face on them. from my ex',
      'my aunt gave me a used candle. like half burnt',
      'a gym membership from my boyfriend. we are no longer together',
      'an empty gift bag. she forgot to put the thing in',
    ],
    ai: [
      { text: "I once got a scented candle that smelled like a mix of vanilla and cleaning products. Still, it's the thought that counts!", tell: 'Rescues the story with a polite moral' },
      { text: "Probably a generic gift card. It's useful, but it lacks a personal touch, you know?", tell: 'Balanced pros-and-cons on a joke question' },
      { text: 'A sweater two sizes too small — though in fairness, I appreciated the effort and creativity behind it.', tell: "Can't be negative without softening it" },
    ],
  },
  {
    id: 'delete-app',
    prompt: 'If you could delete one app forever, which one?',
    human: [
      'linkedin. everyone on there is "thrilled to announce"',
      'whatever app sends me "you have 3 new matches" when i dont',
      'the bank app that logs me out every 40 seconds',
      'tiktok bc i lose 3 hours a night and learn nothing',
      'my alarm clock app. personal vendetta',
    ],
    ai: [
      { text: "Probably social media in general. It's great for staying connected, but it can really take a toll on mental health.", tell: 'Refuses to name an app; gives both sides' },
      { text: 'Definitely any app with excessive notifications — they can be a significant distraction from what truly matters.', tell: 'Vague, formal words like "significant" and "truly"' },
      { text: "Candy Crush lol, I've spent way too much time on it. Digital wellbeing is important!", tell: 'Tacks on a wellness PSA' },
    ],
  },
  {
    id: 'food-take',
    prompt: "What's your most controversial food opinion?",
    human: [
      'cereal is a soup. fight me',
      'plantain is better slightly burnt. the burnt bits are the point',
      'sushi is just cold rice with commitment issues',
      'ketchup on eggs and i will not be taking questions',
      'chocolate ice cream is mid. vanilla carries',
    ],
    ai: [
      { text: "I think pineapple on pizza is actually delicious! The sweet and savory combination is underrated.", tell: 'Picks the most common "controversial" take' },
      { text: "Avocado toast is overrated — but to be fair, everyone's taste is different, and that's okay!", tell: 'A hot take that apologises for itself' },
      { text: 'Breakfast for dinner is elite. Pancakes at 9pm just hit different.', tell: 'Safe opinion everyone already agrees with' },
    ],
  },
  {
    id: 'weekend',
    prompt: 'What did you do last weekend?',
    human: [
      'slept 14 hours and called it self care',
      'my cousins wedding. danced till my legs stopped working',
      'tried to fix my sink. now i also need a plumber',
      'nothing. literally nothing. it was beautiful',
      'watched a whole series then felt empty when it ended',
    ],
    ai: [
      { text: 'I caught up with some friends, went for a nice walk, and finally finished a book I had been meaning to read.', tell: 'Three productive activities, neatly listed' },
      { text: 'Mostly relaxed and recharged. Sometimes you just need a weekend to reset, you know?', tell: 'Generic and nothing specific actually happened' },
      { text: 'Went to a farmers market and tried some amazing local honey — such a fun experience!', tell: 'Upbeat stock-photo weekend with an em dash' },
    ],
  },
  {
    id: 'weird-skill',
    prompt: "What's something you're weirdly good at?",
    human: [
      'guessing the exact time without checking. like within 2 mins',
      'parallel parking. first try every time. my only talent',
      'knowing which queue at the bank will move fastest',
      'falling asleep anywhere. bus, church, standing up once',
      'remembering birthdays of people i dont even like',
    ],
    ai: [
      { text: "I'm surprisingly good at remembering song lyrics, even from songs I've only heard once or twice!", tell: 'A "quirky" skill that\'s really a humble-brag' },
      { text: 'Organizing things! Whether it\'s my closet or a group project, I love bringing order to chaos.', tell: 'Sounds like a job-interview answer' },
      { text: 'Probably making people laugh. Humor is such a great way to connect with others.', tell: 'Claims a trait, then explains its value' },
    ],
  },
  {
    id: 'holiday',
    prompt: 'Describe your dream holiday in one sentence.',
    human: [
      'somewhere with no wifi and a hammock and nobody knows my name',
      'zanzibar, phone off, eating seafood until im ashamed',
      'my own bed for 2 weeks with food delivered. thats the dream',
      'japan in winter. i just want to see snow once',
      'a road trip with my friends where nobody plans anything',
    ],
    ai: [
      { text: 'Exploring the vibrant streets of Tokyo, savoring authentic ramen, and soaking in serene hot springs.', tell: 'Travel-brochure adjectives: vibrant, authentic, serene' },
      { text: "A cozy cabin in the mountains, surrounded by nature, with a good book and a warm cup of coffee — pure bliss.", tell: 'Every cosy cliché, plus an em dash' },
      { text: 'Bali for sure! Beaches, culture, and amazing food — what more could you want?', tell: 'Ends with a rhetorical question' },
    ],
  },
  {
    id: 'laugh',
    prompt: 'What was the last thing that made you laugh out loud?',
    human: [
      'my dad sent a voice note meant for his pastor to the family group',
      'a goat on my street chasing a man in a suit',
      'my friend tripped while saying "watch this"',
      'a tiktok of a cat falling off a fridge. i watched it 11 times',
      'my little brother tried to roast me and called me "medium"',
    ],
    ai: [
      { text: "A funny video of a dog trying to catch its own tail. Animals are honestly the best source of joy!", tell: 'Generic video plus a feel-good conclusion' },
      { text: 'My friend told a hilarious joke at dinner — I laughed so hard I almost cried!', tell: 'Says it was hilarious, but never shares the joke' },
      { text: "Probably a meme someone sent in a group chat. Humor really brightens up the day, doesn't it?", tell: 'Ends on a question to keep the chat going' },
    ],
  },
  {
    id: 'free-hour',
    prompt: 'What would you do with a free hour right now?',
    human: [
      'nap. no question. nap',
      'finally reply to the 40 messages im ignoring. jk i would nap',
      'go buy suya and eat it in the car alone',
      'clean my room… no who am i kidding. scroll',
      'call my grandma, she keeps saying i forgot her',
    ],
    ai: [
      { text: "I'd probably go for a walk, grab a coffee, and spend some time reflecting. It's important to take breaks!", tell: 'Healthy, productive, and preachy' },
      { text: 'Read a few chapters of my book or practice a new hobby — making the most of free time is so rewarding.', tell: 'Too eager to be productive' },
      { text: "Honestly, I'd just relax and binge a show. Gotta recharge sometimes, right?", tell: 'Asks for agreement at the end' },
    ],
  },
  {
    id: 'late-excuse',
    prompt: "What's your go-to excuse for being late?",
    human: [
      '"traffic" even when i walk to work',
      'i say im 5 mins away while still in the shower',
      'blame the bus driver. hes never met me but hes my scapegoat',
      'i dont make excuses i just arrive confidently like its normal',
      '"my phone died" works every time somehow',
    ],
    ai: [
      { text: "Traffic, of course! Though I'm always trying to work on my time management skills.", tell: 'Adds a self-improvement note' },
      { text: 'I usually just say I lost track of time. Honesty is the best policy, after all!', tell: 'Moralises about honesty' },
      { text: 'Unexpected delays — it covers everything from traffic to a missing shoe, haha.', tell: 'Polished "covers everything" framing' },
    ],
  },
  {
    id: 'wish-skill',
    prompt: "What's a skill you wish you had?",
    human: [
      'being able to say no to people without feeling sick',
      'swimming. i am 26 and i sink',
      'cooking rice without it burning at the bottom',
      'whistling. ive tried for 20 years. nothing',
      'drawing hands. everyone i draw has potato hands',
    ],
    ai: [
      { text: "I'd love to speak multiple languages fluently. It would open up so many opportunities to connect with people!", tell: 'Aspirational, LinkedIn-friendly wish' },
      { text: 'Playing the piano! There\'s something magical about being able to create music.', tell: 'Romantic, generic phrasing ("something magical")' },
      { text: "Public speaking — confidence is key, and it's a skill that helps in every area of life.", tell: 'Justifies the answer like an essay' },
    ],
  },
  {
    id: 'pineapple',
    prompt: 'Pineapple on pizza: yes or no, and why?',
    human: [
      'yes and i will die on this hill',
      'no. fruit should not be warm. ever',
      'only if im really hungry and someone else is paying',
      'never tried it. scared to. it feels illegal',
      'yes but only with extra pepper or its pointless',
    ],
    ai: [
      { text: "It's a yes for me! The combination of sweet and savory creates a unique flavor profile.", tell: '"Unique flavor profile" is menu copy' },
      { text: "Honestly, I can see both sides. It's all about personal preference at the end of the day!", tell: 'Fence-sitting on a yes/no question' },
      { text: "No — I respect the people who like it, but pizza should stay classic.", tell: 'Politely respects the other side' },
    ],
  },
]

export const NAMES = [
  'Ada', 'Kofi', 'Mira', 'Jun', 'Tolu', 'Sam', 'Zara', 'Leo', 'Nia', 'Ravi',
  'Ines', 'Theo', 'Amara', 'Kai', 'Lena', 'Obi', 'Yuki', 'Dami', 'Rosa', 'Eli',
]

export const PALETTE = [
  '#FF6B6B', '#FFB547', '#4ADE80', '#38BDF8', '#A78BFA',
  '#F472B6', '#2DD4BF', '#FB923C', '#FACC15', '#818CF8',
]

export const AI_TELLS_SUMMARY = [
  'Em dashes and tidy lists of three',
  'A moral or life lesson nobody asked for',
  'Sits on the fence on a yes/no question',
  'Vague words: vibrant, truly, significant',
  'Says something was funny without the funny part',
]

/** What a wrongly-accused human says on the way out. */
export const HUMAN_PROTESTS = [
  'bro i literally have a dentist appointment tomorrow. im real 😭',
  'wow. i type in lowercase and suddenly im a robot',
  'my mum is going to hear about this',
  'i have never been so offended in my life',
  'ok but do robots have student loans? no? exactly',
  'unbelievable. see you in the next game, detective',
]
