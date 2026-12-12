export const POS_PRODUCT_CATEGORIES = [
  "Eyeglasses",
  "Sunglasses",
  "Power Sunglasses",
  "Computer Glasses",
  "Optical Lenses",
  "Contact Lenses",
  "Accessories",
];
export const POS_PRODUCT_GENDERS = ["Men", "Women", "Unisex", "Kids"];
export const POS_PRODUCT_SPECIFICATIONS = {
  Eyeglasses: [
    {
      key: "brand",
      label: "Brand",
      type: "select-custom",
      options: [
        "Ray-Ban", "Ogle", "Carrera", "Jaguar", "Puma",
        "Titan", "Fastrack", "Canzo", "Ollo", "Para", "Solo",
      ],
    },
    {
      key: "shape",
      label: "Frame Shape",
      type: "select-custom",
      options: [
        "Rectangle", "Square", "Oval", "Aviator",
        "Cat Eye", "Geometric", "Round",
      ],
    },
    {
      key: "frameStyle",
      label: "Frame Style",
      type: "select-custom",
      options: ["Full Rim", "Semi-Rimmed", "Rimless"],
    },
    {
      key: "material",
      label: "Frame Material",
      type: "text",
    },
  ],

  Sunglasses: [
    {
      key: "brand",
      label: "Brand",
      type: "select-custom",
      options: ["Ray-Ban", "Ogle", "Titan", "Fastrack"],
    },
    {
      key: "shape",
      label: "Frame Shape",
      type: "select-custom",
      options: [
        "Aviator", "Butterfly", "Phantos", "Pillow", "Sporty",
        "Teardrop", "Bugeye", "CatEye", "Clubmaster",
        "Geometric", "Navigator", "Oval", "Rectangle",
        "Round", "Square", "Wayfarer", "Wraparound",
        "Hexagon", "Irregular",
      ],
    },
    {
      key: "lensTechnology",
      label: "Lens Technology",
      type: "select-custom",
      options: [
        "Mirrored", "Polarized", "Gradient",
        "Transition", "UV-Protected",
      ],
    },
    {
      key: "frameStyle",
      label: "Frame Style",
      type: "select-custom",
      options: ["Full Rim", "Semi-Rimmed", "Rimless"],
    },
    {
      key: "material",
      label: "Frame Material",
      type: "text",
    },
    {
      key: "lensColor",
      label: "Lens Color",
      type: "text",
    },
  ],

  "Power Sunglasses": [
    {
      key: "brand",
      label: "Brand",
      type: "select-custom",
      options: ["Ray-Ban", "Ogle", "Titan", "Fastrack"],
    },
    {
      key: "shape",
      label: "Frame Shape",
      type: "select-custom",
      options: [
        "Aviator", "Butterfly", "Phantos", "Pillow", "Sporty",
        "Teardrop", "Bugeye", "CatEye", "Clubmaster",
        "Geometric", "Navigator", "Oval", "Rectangle",
        "Round", "Square", "Wayfarer", "Wraparound",
        "Hexagon", "Irregular",
      ],
    },
    {
      key: "lensTechnology",
      label: "Lens Technology",
      type: "select-custom",
      options: [
        "Mirrored", "Polarized", "Gradient",
        "Transition", "UV-Protected",
      ],
    },
    {
      key: "frameStyle",
      label: "Frame Style",
      type: "select-custom",
      options: ["Full Rim", "Semi-Rimmed", "Rimless"],
    },
    {
      key: "material",
      label: "Frame Material",
      type: "text",
    },
    {
      key: "lensColor",
      label: "Lens Color",
      type: "text",
    },
  ],

  "Computer Glasses": [
    {
      key: "brand",
      label: "Brand",
      type: "select-custom",
      options: [
        "Ray-Ban", "Ogle", "Carrera", "Jaguar", "Puma",
        "Titan", "Fastrack", "Canzo", "Ollo", "Para", "Solo",
      ],
    },
    {
      key: "shape",
      label: "Frame Shape",
      type: "select-custom",
      options: [
        "Rectangle", "Square", "Oval", "Aviator",
        "Cat Eye", "Geometric", "Round",
      ],
    },
    {
      key: "frameStyle",
      label: "Frame Style",
      type: "select-custom",
      options: ["Full Rim", "Semi-Rimmed", "Rimless"],
    },
    {
      key: "material",
      label: "Frame Material",
      type: "text",
    },
  ],

  "Optical Lenses": [
    { key: "brand", label: "Lens Brand", type: "text" },
    { key: "lensType", label: "Lens Type", type: "select-custom", options: ["Single Vision", "Progressive", "Bifocal", "Office", "Reading"] },
    { key: "material", label: "Lens Material", type: "text" },
    { key: "index", label: "Refractive Index", type: "select-custom", options: ["1.50", "1.56", "1.60", "1.67", "1.74"] },
  ],
  "Contact Lenses": [
    {
      key: "power",
      label: "Power",
      type: "text",
    },
    {
      key: "brand",
      label: "Brand",
      type: "select-custom",
      options: ["Bausch + Lomb", "CooperVision", "Johnson & Johnson"],
    },
    {
      key: "disposability",
      label: "Disposability",
      type: "select-custom",
      options: ["Daily", "Fortnightly", "Monthly", "Yearly", "Quarterly"],
    },
    {
      key: "lensType",
      label: "Lens Type",
      type: "select-custom",
      options: ["Non Toric", "Toric", "Multifocal", "Colour"],
    },
    {
      key: "lensColor",
      label: "Lens Color",
      type: "text",
    },
  ],

  Accessories: [
    {
      key: "productType",
      label: "Product Type",
      type: "select-custom",
      options: [
        "Lens cleaner",
        "Contact lens solution",
        "Contact lens cases",
        "Spectacle box",
        "Spectacle cleaning cloth",
      ],
    },
    {
      key: "brand",
      label: "Brand",
      type: "text",
    },
  ],
};
export const POS_VARIANT_SIZES = ["Extra Small", "Small", "Medium", "Large"];
