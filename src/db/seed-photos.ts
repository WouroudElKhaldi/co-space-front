// Photos for the sample data. Each alt text describes what the picture shows.
const url = (id: string) => `https://images.unsplash.com/photo-${id}`;

export const photos = {
  officeWood: { id: "1765371515218-0a4c992ba8e2", en: "A shared desk with two monitors and navy chairs in a warm, wood-panelled office", ar: "مكتب مشترك مع شاشتين وكراسٍ زرقاء داكنة في مكتب دافئ مكسو بالخشب" },
  library: { id: "1766506075730-f1d871df530a", en: "A person with headphones working on a laptop at a long wooden desk under green lamps", ar: "شخص يضع سماعات ويعمل على حاسوب محمول على مكتب خشبي طويل تحت مصابيح خضراء" },
  beams: { id: "1794074599895-bb21a953408d", en: "Open desks with monitors under wooden beams, with a staircase and large plants", ar: "مكاتب مفتوحة عليها شاشات تحت عوارض خشبية، مع درج ونباتات كبيرة" },
  cityTable: { id: "1517502884422-41eaead166d4", en: "A long wooden table with white chairs in a meeting room with a city view", ar: "طاولة خشبية طويلة وكراسٍ بيضاء في غرفة اجتماعات تطل على المدينة" },
  glassWall: { id: "1765371513492-264506c3ad09", en: "A round table with flowers and a glass wall looking into a bright office", ar: "طاولة مستديرة عليها ورود وجدار زجاجي يطل على مكتب مضيء" },
  classicRoom: { id: "1790344264089-bdaf6b6d1471", en: "A wooden table, a bookcase and two lamps in a classic room with a herringbone floor", ar: "طاولة خشبية ومكتبة ومصباحان في غرفة كلاسيكية بأرضية خشبية مرصوفة بنمط السمكة" },
  stringLights: { id: "1527192491265-7e15c55b1ed2", en: "People working at long wooden tables under string lights in a large open room", ar: "أشخاص يعملون على طاولات خشبية طويلة تحت أضواء معلقة في قاعة مفتوحة واسعة" },
  sofaLounge: { id: "1524758631624-e2822e304c36", en: "A lounge with a grey sofa, pastel chairs and a tall floor lamp", ar: "صالة فيها أريكة رمادية وكراسٍ بألوان هادئة ومصباح أرضي طويل" },
  greenLounge: { id: "1604328698692-f76ea9498e76", en: "A bright lounge with green armchairs, plants and a few people talking at a table", ar: "صالة مشرقة فيها كراسٍ خضراء ونباتات وبعض الأشخاص يتحدثون حول طاولة" },
  glassCorridor: { id: "1497366754035-f200968a6e72", en: "A glass-walled corridor with black frames, and a small seating area behind the glass", ar: "ممر بجدران زجاجية وإطارات سوداء، وخلفه ركن جلوس صغير" },
  ovalTable: { id: "1571624436279-b272aff752b5", en: "An oval meeting table with tan leather chairs and a blue painting on the wall", ar: "طاولة اجتماعات بيضاوية وكراسٍ جلدية بنية فاتحة ولوحة زرقاء على الجدار" },
  pinkChairs: { id: "1497366811353-6870744d04b2", en: "A long table with pink chairs in an industrial room with tall windows", ar: "طاولة طويلة وكراسٍ وردية في غرفة بطابع صناعي ونوافذ عالية" },
  workshop: { id: "1542744173-8e7e53415bb0", en: "A group with laptops around a curved table while a person presents on a screen", ar: "مجموعة بحواسيبها حول طاولة منحنية بينما يقدّم شخص عرضاً على الشاشة" },
  hall: { id: "1505373877841-8d25f7d46678", en: "A speaker presenting on a large screen to a full, dark hall", ar: "متحدث يقدّم على شاشة كبيرة أمام قاعة مظلمة ممتلئة بالحضور" },
  soloDesk: { id: "1497215842964-222b430dc094", en: "A desk with a monitor and a plant by a large window over the city", ar: "مكتب عليه شاشة ونبتة بجانب نافذة كبيرة تطل على المدينة" },
} as const;

export type Photo = { url: string; altEn: string; altAr: string };
const photo = (p: { id: string; en: string; ar: string }): Photo => ({ url: url(p.id), altEn: p.en, altAr: p.ar });

/** The pictures of each space's main gallery, first one is the cover. */
export const galleries: Record<string, Photo[]> = {
  shubbak: [photo(photos.officeWood), photo(photos.stringLights)],
  warak: [photo(photos.library)],
  warsheh: [photo(photos.beams)],
  tawleh: [photo(photos.cityTable)],
  rasif: [photo(photos.glassWall)],
  fanous: [photo(photos.classicRoom)],
  hawsh: [photo(photos.greenLounge), photo(photos.stringLights)],
  sahat: [photo(photos.cityTable), photo(photos.workshop)],
  karm: [photo(photos.sofaLounge)],
  khan: [photo(photos.hall), photo(photos.library)],
  burj: [photo(photos.glassWall), photo(photos.glassCorridor)],
  zaytoun: [photo(photos.beams), photo(photos.pinkChairs)],
};

/** The pictures of a room, by its type. */
export const roomPhotos: Record<string, Photo[]> = {
  open_area: [photo(photos.officeWood), photo(photos.stringLights)],
  shared_lounge: [photo(photos.sofaLounge)],
  private_lounge: [photo(photos.greenLounge)],
  zoom_pod: [photo(photos.glassCorridor)],
  meeting_room: [photo(photos.ovalTable), photo(photos.pinkChairs)],
  workshop_room: [photo(photos.workshop)],
  event_hall: [photo(photos.hall)],
  solo_room: [photo(photos.soloDesk)],
};
