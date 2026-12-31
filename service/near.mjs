// What stands around a place in a long line of posts, as much to each side as one reads within a few screens. The service
// gives that whole as somebody comes there, and the page asks for the next as they go on.
const SIDE = 12_000;
const HEADING = 400;

export function near(line, at) {
  const side = (all) => {
    let size = 0;
    const end = all.findIndex((one) => (size += one.size + HEADING) > SIDE);
    return end < 0 ? all : all.slice(0, end);
  };
  const from = line.findIndex(({ id }) => id === at);
  return from < 0 ? [] : [...side(line.slice(0, from).reverse()).reverse(), line[from], ...side(line.slice(from + 1))];
}
