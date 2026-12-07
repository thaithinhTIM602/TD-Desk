// First entry is the printable singular. Other entries are accepted prompt spellings.
import {objectAliases} from "./object-atlas.js";
export const objects = {
  pho:["phở","pho","bowl of pho","bowls of pho","pho bowl"], noodles:["ramen","noodles","bowl of ramen","bowl of noodles"],
  rice:["rice","bowl of rice","rice bowl"], roll:["spring roll","spring rolls","summer roll","summer rolls","egg rolls","egg roll"],
  lime:["lime","limes","lime wedge","lime wedges"], lemon:["lemon","lemons","lemon wedge","lemon wedges"],
  icedcoffee:["iced coffee","iced coffees","glass of iced coffee"], coffee:["coffee","coffees","cup of coffee","coffee cup"],
  tea:["tea","teas","cup of tea","iced tea"], water:["glass of water","glasses of water","water glass","water"],
  juice:["juice","orange juice","apple juice","glass of juice"], milk:["milk","glass of milk"],
  pizza:["pizza","pizzas"], sushi:["sushi","sushi roll","sushi rolls"], burger:["burger","burgers","hamburger","hamburgers"],
  sandwich:["sandwich","sandwiches"], bread:["bread","loaf of bread","loaves of bread","baguette","baguettes"],
  egg:["egg","eggs","fried egg","fried eggs"], banana:["banana","bananas"], apple:["apple","apples"], pear:["pear","pears"], orange:["orange","oranges"],
  strawberry:["strawberry","strawberries"], grape:["grape","grapes"], grapebunch:["bunch of grapes","bunches of grapes","grape bunch","grape bunches","cluster of grapes"],
  watermelon:["watermelon","watermelons"], melonslice:["watermelon slice","watermelon slices","slice of watermelon","slices of watermelon"],
  mango:["mango","mangoes","mangos"], pineapple:["pineapple","pineapples"], peach:["peach","peaches"],
  cherry:["cherry","cherries"], kiwi:["kiwi","kiwis","kiwifruit","kiwi fruit","kiwi slice"], blueberry:["blueberry","blueberries"],
  dragonfruit:["dragon fruit", "dragon fruits", "dragonfruit", "dragonfruits", "pitaya", "pitayas", "pitahaya"],
  rambutan:["rambutan", "rambutans"],
  durian:["durian", "durians"],
  papaya:["papaya", "papayas"],
  starfruit:["star fruit", "star fruits", "starfruit", "starfruits", "carambola", "carambolas"],
  pomegranate:["pomegranate", "pomegranates"],
  mangosteen:["mangosteen", "mangosteens"],
  coconut:["coconut", "coconuts"],
  avocado:["avocado", "avocados", "avocado half"],
  plum:["plum", "plums"],
  fig:["fig", "figs"],
  raspberry:["raspberry", "raspberries"],
  blackberry:["blackberry", "blackberries"],
  lychee:["lychee", "lychees", "litchi", "litchis"],
  longan:["longan", "longans"],
  guava:["guava", "guavas"],
  grapefruit:["grapefruit", "grapefruits"],
  passionfruit:["passion fruit", "passion fruits", "passionfruit", "passionfruits"],
  persimmon:["persimmon", "persimmons"],
  jackfruit:["jackfruit", "jackfruits", "jack fruit"],
  apricot:["apricot", "apricots"],
  cantaloupe:["cantaloupe", "cantaloupes", "rockmelon", "rockmelons"],
  plate:["plate","plates"], bowl:["bowl","bowls"], fork:["fork","forks"], spoon:["spoon","spoons"],
  laptop:["laptop","laptops","macbook","macbooks","laptop computer"], notebook:["notebook","notebooks","notepad","notepads"],
  calculator:["calculator","calculators"], book:["book","books","textbook","textbooks"], pencil:["pencil","pencils","pen","pens"],
  backpack:["backpack","backpacks","schoolbag"], lamp:["desk lamp","desk lamps","lamp","lamps"], phone:["phone","phones","iphone","smartphone"],
  train:["train","trains","passenger train"], bus:["bus","buses","school bus"], car:["car","cars","taxi","taxis"],
  bike:["bicycle","bicycles","bike","bikes"], plane:["airplane","airplanes","plane","planes","aircraft"],
  boat:["boat","boats","sailboat","sailboats"], bench:["bench","benches"], house:["house","houses","home","homes"],
  building:["building","buildings","apartment building","apartment buildings"], shop:["shop","shops","store","stores"],
  tree:["tree","trees"], peartree:["pear tree","pear trees"], orangetree:["orange tree","orange trees"], appletree:["apple tree","apple trees"],
  flower:["flower","flowers"], mountain:["mountain","mountains"], river:["river","rivers","stream"], cloud:["cloud","clouds"],
  person:["person","people","passenger","passengers","student","students","child","children","boy","boys","girl","girls","man","men","woman","women"],
  tabletop:["table","tables","dining table","dining tables","kitchen table","kitchen tables","wooden table","wooden tables"],
  ...objectAliases
};
export const fruitKinds = new Set(["avocado","plum","fig","raspberry","blackberry","lychee","longan","guava","grapefruit","passionfruit","persimmon","jackfruit","apricot","cantaloupe","dragonfruit","rambutan","durian","papaya","starfruit","pomegranate","mangosteen","coconut","banana","apple","pear","orange","lemon","lime","strawberry","grape","grapebunch","watermelon","melonslice","mango","pineapple","peach","cherry","kiwi","blueberry"]);
export const paint = {red:"#c65547",orange:"#dd8f48",yellow:"#e7bf62",green:"#789361",blue:"#6698ae",purple:"#9582a2",pink:"#d39195",brown:"#9b7257",black:"#43505a",white:"#fff8e8",grey:"#8f9695",gray:"#8f9695"};
export const settings = ["paper","table","desk","station","farm","park","street","room","beach","landscape"];
export const skies = ["clear","sunny","cloudy","rain","snow"];
export const simple = text => String(text||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[’‘]/g,"'").replace(/[‐‑–]/g,"-");
export const numberWords = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty","twenty-one","twenty-two","twenty-three","twenty-four"];
export const numberPattern = "(?:\\d+|"+[...numberWords].reverse().join("|")+"|a pair of|a dozen|a|an)";
export function amount(word){return /^\d+$/.test(word)?Number(word):word==="a pair of"?2:word==="a dozen"?12:/^(a|an)$/.test(word)?1:numberWords.indexOf(word);}
