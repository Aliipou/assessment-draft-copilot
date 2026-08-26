/**
 * Six synthetic shift notes, written for this prototype.
 *
 * All six are invented. They are not derived from, copied from or paraphrased
 * from any real note, dataset or published case study. There are no names, no
 * dates of birth, no addresses and no identifiers of any kind: the person is
 * only ever "the client" / "asiakas".
 *
 * Each note is chosen to exercise a different part of the verification layer:
 * the happy path, non-ASCII offsets, hedged language, contradiction, an
 * off-topic note that must yield nothing, and a long note with the evidence
 * buried in the middle.
 */

export type SeedNote = {
  id: string;
  label: string;
  locale: "en" | "fi";
  meta: string;
  body: string;
  is_synthetic: true;
};

export const SEED_NOTES: SeedNote[] = [
  {
    id: "note-1-straightforward",
    label: "1 · straightforward",
    locale: "en",
    meta: "Note 1 · en · morning shift",
    body: `Morning shift. Client awake and up before the trolley came round.

Needed help from one carer to get out of the bed and across into the chair, one person steadying at the hips, no hoist. Walked to the day room afterwards with the wheeled frame, no hands on, staff within arm's reach the whole way.

Managed the top half of dressing alone. Carer put on the trousers and socks.

Ate the full portion at breakfast without any help, handled the cutlery fine, drank two cups of coffee. Appetite no different from the rest of the week and finished lunch as well.

Knew the day of the week and named the day room when asked. Chatty all morning, laughing with the two others at the table.`,
    is_synthetic: true,
  },
  {
    id: "note-2-finnish-night",
    label: "2 · fi, yövuoro",
    locale: "fi",
    meta: "Note 2 · fi · night shift",
    body: `Yövuoro. Asiakas heräsi kahdesti yön aikana, molemmilla kerroilla wc-käynnin vuoksi.

Siirtyi vuoteesta pyörätuoliin yhden hoitajan avustamana, nousu sujui rauhallisesti eikä kipua ilmennyt. Käytävällä asiakas liikkui rollaattorin kanssa ja hoitaja käveli vieressä koko matkan.

Yöpalan asiakas jätti melkein kokonaan syömättä. Ruokahalu on ollut selvästi heikompi koko viikon ja iltapalat ovat jääneet puolikkaiksi.

Kello kolmen aikaan asiakas kysyi toistuvasti, onko nyt aamu ja missä hänen oma keittiönsä on. Rauhoittui, kun yövalo sytytettiin, ja nukkui aamuyöstä noin kaksi tuntia yhtäjaksoisesti.

Pukeutumisesta ei havaintoja tällä vuorolla. Mieliala vaikutti tasaiselta, ei itkuisuutta. Kaatumisia ei tämän vuoron aikana.`,
    is_synthetic: true,
  },
  {
    id: "note-3-hedged",
    label: "3 · hedged",
    locale: "en",
    meta: "Note 3 · en · quiet late shift",
    body: `Quiet shift, little to report.

Client seemed a little unsteady on the way back from the day room, though the floor had just been mopped and it may well have been that. Got there fine either way.

Possibly slightly less appetite than usual at lunch — left maybe a third, or it might have been a smaller portion to start with, hard to say from the trolley.

Might have needed a hand getting out of the chair, or might just have been slow about it. I was at the other end of the room.

Seemed a bit quieter than yesterday, but was up late watching the football, so that could be all it is. May have been a bit confused about the time when I looked in, though it was late and the corridor lights were off by then.

Dressed as far as I saw. Nothing else.`,
    is_synthetic: true,
  },
  {
    id: "note-4-contradicts",
    label: "4 · contradicts itself",
    locale: "en",
    meta: "Note 4 · en · afternoon shift",
    body: `Afternoon shift.

Client walked to the bathroom unaided, no frame, steady the whole way. Back in the chair by half past two with the paper.

Lunch went down well. Full plate, no help needed with the cutlery, took the tablets with juice afterwards.

Relative rang at three and spoke to the client on the ward phone for about ten minutes. Good call, client in fine form after it.

A carer walked the client along the same corridor to the bathroom, with a hand under one arm the whole way there and back. In the chair again by four.

Dozed for a bit before tea. About half the sandwich. Knew where they were and asked after the physio by name.`,
    is_synthetic: true,
  },
  {
    id: "note-5-off-topic",
    label: "5 · off-topic",
    locale: "en",
    meta: "Note 5 · en · day room, maintenance",
    body: `Window latch in the day room is broken. The catch on the left-hand pane has sheared off, so the window will not sit shut and it bangs in any wind. Taped it closed for now and put a line on the whiteboard.

Rang maintenance at ten past eleven. They logged it and said someone would come out tomorrow morning. Reference number is in the diary on the desk.

A visitor turned up at half nine asking for the day room. They had the wrong afternoon, the booking is for Thursday. Showed them back to reception and they said they would come again then.`,
    is_synthetic: true,
  },
  {
    id: "note-6-long-rambling",
    label: "6 · long, rambling",
    locale: "en",
    meta: "Note 6 · en · late shift handover",
    body: `Handover, late shift into night. Long one, sorry.

The heating in the west corridor is still not right. Radiators at the far end are barely warm and the thermostat by the linen cupboard is reading eighteen. Logged it again, third time this month. Estates say they will look at the valve when they are next in. Extra blankets out of the store cupboard in the meantime, everyone on that side has one.

New agency carer on tonight, first shift with us. Showed her the key codes, the fire panel and where the incident book lives. She is fine but double check anything to do with the trolley, she has not used this model before and the lower drawer sticks.

Pharmacy delivery did not arrive. Chased it twice. The driver is apparently doing two rounds tonight and we are on the second. The morning box is complete so nothing is missed before eight. Left a note for the early shift to check the fridge items first thing rather than assume.

Client needed help from one carer to get from the bed across into the chair after the afternoon rest, one person taking the weight at the elbow. Walked to the dining room afterwards with the frame and a carer alongside, slow but no wobble. Left most of the dinner, potatoes untouched, about a third of the fish. Third day now of finishing less than half of what goes in front of them and the appetite has clearly dropped off since the weekend.

Slid off the edge of the chair in the day room just before six and ended up sitting on the floor. No injury, checked over, back in the chair inside a couple of minutes, no complaints of pain since. This is the second fall this month.

The daughter rang about half seven. Wants to know about the weekend visit and whether the family can bring the dog in with them. Told her someone will ring her back tomorrow, her number is on the pad by the phone. She also asked about the laundry, two cardigans have gone missing. I have been through the labelling in the laundry room and will chase it in the morning.

Bins were not collected on the west side again. Rang the number on the sheet, no answer after six, so that is one for tomorrow as well.

Nothing else outstanding. The bed rail in room four still needs looking at by maintenance and it is on the same job number as the window latch, so whoever comes out for one can do both.`,
    is_synthetic: true,
  },
];

export function getSeedNote(id: string): SeedNote | undefined {
  return SEED_NOTES.find((n) => n.id === id);
}
