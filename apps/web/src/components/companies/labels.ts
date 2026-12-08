/** Shared by server pages and client forms (plain module, no "use client"). */
export const FIELD_LABELS={
 ru:{display_name:'Имя',profession:'Профессия',title:'Заголовок страницы',about:'О себе'},
 kk:{display_name:'Аты',profession:'Мамандығы',title:'Бет тақырыбы',about:'Өзі туралы'},
} as const;
export const RELATION_LABELS={
 ru:{employee:'Сотрудник',contractor:'Подрядчик',renter:'Арендует место',partner:'Партнёр'},
 kk:{employee:'Қызметкер',contractor:'Мердігер',renter:'Орын жалдайды',partner:'Серіктес'},
} as const;
