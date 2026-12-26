import config from "@/server/config";
import { hashPassword } from "@/server/database/password";

// User ids, so the demo buttons still work after a visitor changes the account's e-mail.
const DEMO_ACCOUNTS = {
  resident: 0,
  admin: 2,
};

// Deliberately obvious: they guard seeded accounts of a demo, whose password is public too.
const QUESTIONS = [
  { question: "What is the capital of France?", answer: "Paris" },
  { question: "Which continent is Egypt on?", answer: "Africa" },
];

const HOUR = 1000 * 60 * 60;

// Extra reports so the list spans more than one page; ids continue after the hand-written ones.
// [title, description, status, hours ago, author, city, latitude, longitude]
const MORE_REPORTS = [
  ["Overflowing Bins at Main Square", "Public bins have not been emptied for days and litter is blowing around the square.", "New", 3, 1, "Main Square, Krakow", 50.0617, 19.9373],
  ["Oil Stain on Vistula Bank", "A large oil slick is visible along the river bank near the footbridge.", "Pending", 8, 2, "Kazimierz, Krakow", 50.0497, 19.9445],
  ["Burning Waste Behind Allotments", "Smoke and a strong plastic smell from waste being burnt behind the allotment gardens.", "New", 14, 3, "Nikiszowiec, Katowice", 50.2397, 19.0948],
  ["Dead Fish in the Pond", "A dead fish washed up among litter on the muddy edge of the pond.", "Pending", 20, 0, "Malta Lake, Poznan", 52.4030, 16.9770],
  ["Construction Dust Over the Street", "Dust from a demolition site covers cars and windows in the whole block.", "Resolved", 30, 1, "Podgorze, Krakow", 50.0432, 19.9514],
  ["Fly-Tipping under the Warning Sign", "Bags and boxes of rubbish dumped in the corner right below the no fly-tipping sign.", "New", 36, 2, "Mokotow, Warsaw", 52.1934, 21.0347],
  ["Sewage Smell near the Playground", "Persistent sewage smell around the playground, children avoid it.", "Pending", 44, 3, "Oliwa, Gdansk", 54.4100, 18.5600],
  ["Collapsed Fence Full of Rubbish", "A broken fence and wall have fallen into the bushes and litter is collecting inside.", "New", 52, 0, "Czyzyny, Krakow", 50.0678, 20.0187],
  ["Broken Glass Left on the Ground", "A smashed window pane lies in the open, dangerous for children and dogs.", "Resolved", 60, 1, "Blonia, Krakow", 50.0613, 19.9137],
  ["Foam on the River", "White foam gathers on the rapids in the woods and does not dissolve.", "Pending", 70, 2, "Slodowa Island, Wroclaw", 51.1130, 17.0480],
  ["Mattress Dumped on the Pavement", "An old mattress and household waste have been left next to the building for a week.", "New", 80, 3, "Piotrkowska Street, Lodz", 51.7592, 19.4560],
  ["Rubbish Bags beside the Bin Store", "Bags of rubbish left on the pavement are piling up next to the bin enclosure.", "New", 90, 0, "Plaszow, Krakow", 50.0364, 19.9632],
  ["Overgrown Vacant Lot", "Weeds and self-seeded bushes have taken over the lot and hide dumped waste.", "Pending", 100, 1, "Debniki, Krakow", 50.048, 19.923],
  ["Litter after the Street Event", "Cups, cans and packaging were left around the bin after the weekend event.", "Resolved", 110, 2, "Park Jordana, Krakow", 50.0585, 19.9134],
  ["Leaking Waste Container", "A cracked container is spilling its contents onto the ground.", "New", 120, 3, "Hala Targowa, Gdansk", 54.3490, 18.6460],
  ["Smoke over the Rooftops", "Chimneys release thick smoke on cold evenings and the smell reaches the flats.", "Pending", 130, 0, "Swoszowice, Krakow", 49.9984, 19.9399],
  ["Blocked Storm Drain on the Corner", "Leaves and rubbish clog the drain, the crossing floods after every rain.", "Resolved", 210, 1, "Grzegorzki, Krakow", 50.0599, 19.9611],
  ["Felled Tree without a Notice", "A mature tree was cut down next to the estate with no sign of a permit.", "Pending", 290, 2, "Ursynow, Warsaw", 52.1505, 21.0450],
  ["Stagnant Ditch Full of Litter", "Green stagnant water and plastic bags fill the roadside ditch.", "Resolved", 430, 3, "Jezyce, Poznan", 52.4125, 16.9006],
  ["Uncovered Coal Heap", "Wind carries coal dust from an uncovered heap at the edge of the woods.", "New", 610, 1, "Zaborze, Zabrze", 50.3019, 18.8156],
];

// Status changes a seeded report went through to reach its status.
const STEPS_TO = {
  New: [],
  Pending: ["Pending"],
  Resolved: ["Pending", "Resolved"],
};

const mockData = {
  roles: [
    {
      name: "user",
      description: "Standard user with basic permissions",
      permissions: "007", // Default permissions for 'user' role
    },
    {
      name: "admin",
      description: "Administrator with full permissions",
      permissions: "777", // Full permissions for 'admin' role
    },
    {
      name: "guest",
      description: "Guest user with limited permissions",
      permissions: "004", // Limited permissions for 'guest' role
    },
  ],
  geoLocations: [
    { id: 0, latitude: 50.0614, longitude: 19.9372, city: "Planty, Krakow" },
    { id: 1, latitude: 50.072, longitude: 20.0372, city: "Nowa Huta, Krakow" },
    {
      id: 2,
      latitude: 52.2417,
      longitude: 21.0305,
      city: "Vistula Boulevards, Warsaw",
    },
    { id: 3, latitude: 50.0603, longitude: 19.9003, city: "Rudawa, Krakow" },
    ...MORE_REPORTS.map(([, , , , , city, latitude, longitude], index) => ({
      id: 4 + index,
      latitude,
      longitude,
      city,
    })),
  ],
  userDetails: [
    {
      id: 0,
      name: "Jane Doe",
      avatar: "/public/images/avatars/user_0.jpg",
    },
    {
      id: 1,
      name: "Mike Chen",
      avatar: "/public/images/avatars/user_1.jpg",
    },
    {
      id: 2,
      name: "Sarah Johnson",
      avatar: "/public/images/avatars/user_2.jpg",
    },
    {
      id: 3,
      name: "David Park",
      avatar: "/public/images/avatars/user_3.jpg",
    },
  ],
  reports: [
    {
      id: 0,
      title: "Big Air Pollution in Central Park",
      description:
        "High levels of air pollution detected in Central Park, affecting local wildlife and residents.",
      status: "Resolved",
      createdAt: Date.now() - 1000 * 60 * 60 * 24 * 2, // 2 days ago
      updatedAt: Date.now() - 1000 * 60 * 60 * 25, // 1 day and 1 hour ago
      geoLocationId: 0,
      authorId: 0,
      image: "/public/images/reports/report_0.jpg",
    },
    {
      id: 1,
      title: "Factory Air Pollution",
      description:
        "Heavy smoke emission from industrial area affecting local air quality.",
      status: "New",
      createdAt: Date.now() - 1000 * 60 * 60 * 5, // 5 hours ago
      updatedAt: null,
      geoLocationId: 1,
      authorId: 1,
      image: "/public/images/reports/report_1.jpg",
    },
    {
      id: 2,
      title: "Illegal Dumping at River Park",
      description:
        "Large amounts of construction waste found near the riverside park.",
      status: "Pending",
      createdAt: Date.now() - 1000 * 60 * 60 * 5, // 5 hours ago
      updatedAt: Date.now() - 1000 * 60 * 60 * 2, // 2 hours ago
      geoLocationId: 2,
      authorId: 2,
      image: "/public/images/reports/report_2.jpg",
    },
    {
      id: 3,
      title: "Water Contamination",
      description:
        "Chemical discharge detected in local stream causing health concerns.",
      status: "New",
      createdAt: Date.now() - 1000 * 60 * 60 * 24, // 1 day ago
      updatedAt: null,
      geoLocationId: 3,
      authorId: 3,
      image: "/public/images/reports/report_3.jpg",
    },
    ...MORE_REPORTS.map(
      ([title, description, status, hoursAgo, authorId], index) => ({
        id: 4 + index,
        title,
        description,
        status,
        createdAt: Date.now() - HOUR * hoursAgo,
        updatedAt: status === "New" ? null : Date.now() - HOUR * (hoursAgo - 2),
        geoLocationId: 4 + index,
        authorId,
        image: `/public/images/reports/report_${4 + index}.jpg`,
      }),
    ),
  ],
  users: [
    {
      id: 0,
      email: "test@user.com",
      password: hashPassword(config.demoPassword),
    },
    {
      id: 1,
      email: "test2@user.com",
      password: hashPassword(config.demoPassword),
    },
    {
      id: 2,
      email: "test3@user.com",
      password: hashPassword(config.demoPassword),
      role: "admin", // Mocking an admin user
    },
    {
      id: 3,
      email: "test4@user.com",
      password: hashPassword(config.demoPassword),
    },
  ],
  statusHistory: [
    {
      id: 1,
      reportId: 0,
      status: "Pending",
      changedBy: 2,
      changedAt: Date.now() - 1000 * 60 * 60 * 36,
    },
    {
      id: 2,
      reportId: 0,
      status: "Resolved",
      changedBy: 2,
      changedAt: Date.now() - 1000 * 60 * 60 * 25,
    },
    {
      id: 3,
      reportId: 2,
      status: "Pending",
      changedBy: 2,
      changedAt: Date.now() - 1000 * 60 * 60 * 2,
    },
    ...MORE_REPORTS.flatMap(([, , status, hoursAgo], index) =>
      STEPS_TO[status].map((step, position) => ({
        id: 100 + index * 2 + position,
        reportId: 4 + index,
        status: step,
        changedBy: 2,
        changedAt: Date.now() - HOUR * (hoursAgo - 1 - position),
      })),
    ),
  ],
  activeSessions: [],
  comments: [
    {
      id: 1,
      reportId: 0,
      authorId: 1,
      content:
        "I noticed the pollution levels are particularly high near the playground area. We need to take action quickly.",
      createdAt: Date.now() - 1000 * 60 * 60 * 24, // 1 day ago
      updatedAt: Date.now() - 1000 * 60 * 60 * 12, // 12 hours ago
    },
    {
      id: 2,
      reportId: 1,
      authorId: 2,
      content:
        "The factory emissions are affecting our health. We should report this to the local authorities.",
      createdAt: Date.now() - 1000 * 60 * 60 * 5, // 5 hours ago
      updatedAt: null,
    },
    {
      id: 3,
      reportId: 2,
      authorId: 3,
      content:
        "Illegal dumping is a serious issue. We need to gather more evidence and report it.",
      createdAt: Date.now() - 1000 * 60 * 60 * 2, // 2 hours ago
      updatedAt: Date.now() - 1000 * 60 * 60, // 1 hour ago
    },
    {
      id: 4,
      reportId: 3,
      authorId: 2,
      content:
        "Water contamination can have severe health impacts. We should escalate this issue immediately.",
      createdAt: Date.now() - 1000 * 60 * 60 * 24, // 1 day ago
      updatedAt: null,
    },
    {
      id: 5,
      reportId: 0,
      authorId: 3,
      content:
        "I agree, the air quality is deteriorating. We need to raise awareness in the community.",
      createdAt: Date.now() - 1000 * 60 * 60 * 12, // 12 hours ago
      updatedAt: null,
    },
    {
      id: 6,
      reportId: 1,
      authorId: 1,
      content:
        "Let's organize a community meeting to discuss this issue and find solutions.",
      createdAt: Date.now() - 1000 * 60 * 60 * 3, // 3 hours ago
      updatedAt: null,
    },
    {
      id: 7,
      reportId: 2,
      authorId: 0,
      content:
        "I have seen similar issues in other areas. We should collaborate with environmental groups.",
      createdAt: Date.now() - 1000 * 60 * 60, // 1 hour ago
      updatedAt: null,
    },
    {
      id: 8,
      reportId: 3,
      authorId: 1,
      content:
        "The local government needs to take this seriously. We should petition for action.",
      createdAt: Date.now() - 1000 * 60 * 60 * 6, // 6 hours ago
      updatedAt: null,
    },
  ],
};

export { DEMO_ACCOUNTS, QUESTIONS };
export default mockData;
