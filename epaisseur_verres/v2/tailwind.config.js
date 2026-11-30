// Configuration Tailwind de la V2 (reprise de la maquette : couleurs navy / optic, Inter + Plus Jakarta Sans)
module.exports = {
  content: [__dirname + "/page.src.html"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "Segoe UI", "sans-serif"],
        display: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        navy: { 900: "#0A1D37", 800: "#0F294A", 700: "#183B66" },
        optic: { 600: "#2563EB", 500: "#3B82F6", 100: "#DBEAFE", 50: "#EFF6FF" },
      },
    },
  },
};
