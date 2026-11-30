import type { BlockState, GeneratedStructure } from './nbt'
import type { TextFileWriter } from './preview'
import type { JsonFileWriter } from './controller'
import { rotatedFillBounds, splitStructureRegions, type Rotation } from './geometry'

const CONTROLLER_BLOCK = 'minecraft:note_block'
const SURVEYOR_BLOCK = 'minecraft:note_block'
const SURVEYOR_TOOL_ITEM = 'minecraft:carrot_on_a_stick'
const BANK_CARD_ITEM = 'minecraft:warped_fungus_on_a_stick'

const OWNER_OBJECTIVES = ['bt_owner0', 'bt_owner1', 'bt_owner2', 'bt_owner3']
const CONFIRM_OBJECTIVES = ['bt_confirm1', 'bt_confirm2']
const OWNER_CHECK_TAG = 'bt_owner_check'
const PLAN_OWNER_MATCH_TAG = 'bt_plan_owner_match'
const PLAN_OWNER_ONLINE_TAG = 'bt_plan_owner_online'
const NEW_PLAN_ANCHOR_TAG = 'bt_new_plan_anchor'
const UNDO_OWNER_MATCH_TAG = 'bt_undo_owner_match'
const NEW_UNDO_ANCHOR_TAG = 'bt_new_undo_anchor'
const OWNED_UNDO_ANCHOR_TAG = 'bt_owned_undo_anchor'
const PLAN_ANCHOR = '@e[type=minecraft:marker,tag=bt_plan_anchor,limit=1]'
const OWNED_PLAN_ANCHOR =
  '@e[type=minecraft:marker,tag=bt_plan_anchor,tag=' +
  PLAN_OWNER_MATCH_TAG +
  ',limit=1]'

function mcfunction(lines: string[]) {
  return lines.join('\n') + '\n'
}

function chat(text: string, color: string) {
  return JSON.stringify({ text, color })
}

function relative(value: number) {
  return value === 0 ? '~' : '~' + value
}

function stateSnbt(state: BlockState) {
  if (!state.properties.length) {
    return '{Name:"' + state.name + '"}'
  }

  return (
    '{Name:"' +
    state.name +
    '",Properties:{' +
    state.properties
      .map(([key, value]) => '"' + key + '":"' + value + '"')
      .join(',') +
    '}}'
  )
}

const quaternions = [
  '[0.0f,0.0f,0.0f,1.0f]',
  '[0.0f,-0.7071068f,0.0f,0.7071068f]',
  '[0.0f,1.0f,0.0f,0.0f]',
  '[0.0f,0.7071068f,0.0f,0.7071068f]',
]

function rotatedBlockOffset(rotation: number): [number, number, number] {
  if (rotation === 1) return [1, 0, 0]
  if (rotation === 2) return [1, 0, 1]
  if (rotation === 3) return [0, 0, 1]
  return [0, 0, 0]
}

function rotatedCoords(
  x: number,
  y: number,
  z: number,
  rotation: number,
): [number, number, number] {
  if (rotation === 0) return [x, y, z]
  if (rotation === 1) return [-z, y, x]
  if (rotation === 2) return [-x, y, -z]
  return [z, y, -x]
}

function ownerMatchConditions(source: string) {
  return OWNER_OBJECTIVES.map(
    (objective) => 'if score @s ' + objective + ' = ' + source + ' ' + objective,
  ).join(' ')
}

function copyOwnerScores(target: string) {
  return OWNER_OBJECTIVES.map(
    (objective) =>
      'scoreboard players operation ' +
      target +
      ' ' +
      objective +
      ' = @s ' +
      objective,
  )
}

function ownerMatch(target: string, matchTag: string) {
  return [
    'function builder_tables_generated:controller_block/owner/capture',
    'tag @a remove ' + OWNER_CHECK_TAG,
    'tag @s add ' + OWNER_CHECK_TAG,
    'tag ' + target + ' remove ' + matchTag,
    'execute as ' +
      target +
      ' ' +
      ownerMatchConditions('@a[tag=' + OWNER_CHECK_TAG + ',limit=1]') +
      ' run tag @s add ' +
      matchTag,
    'tag @s remove ' + OWNER_CHECK_TAG,
  ]
}

function planOwnerGuard(missing: string, notOwner: string) {
  return [
    'function builder_tables_generated:controller_block/owner/check_plan',
    'execute unless entity ' +
      PLAN_ANCHOR +
      ' run tellraw @s ' +
      chat(missing, 'red'),
    'execute unless entity ' + PLAN_ANCHOR + ' run return 0',
    'execute unless entity ' +
      OWNED_PLAN_ANCHOR +
      ' run tellraw @s ' +
      chat(notOwner, 'red'),
    'execute unless entity ' + OWNED_PLAN_ANCHOR + ' run return 0',
  ]
}

function controllerItemSnbt1201() {
  const nameJson = JSON.stringify({
    text: 'Bloque de Planificación',
    color: 'gold',
    italic: false,
  })
  const lore1 = JSON.stringify({
    text: 'Colócalo y haz clic derecho para abrir los planos',
    color: 'gray',
    italic: false,
  })
  const lore2 = JSON.stringify({
    text: 'Clic izquierdo puesto: recoger bloque',
    color: 'dark_gray',
    italic: false,
  })
  return `${CONTROLLER_BLOCK}{builder_tables_controller:1b,display:{Name:${JSON.stringify(nameJson)},Lore:[${JSON.stringify(lore1)},${JSON.stringify(lore2)}]}}`
}

function surveyorBlockItemSnbt1201() {
  const nameJson = JSON.stringify({
    text: 'Bloque de Topografía y Demolición',
    color: 'gold',
    bold: true,
    italic: false,
  })
  const lore1 = JSON.stringify({
    text: 'Centro de Obras y Demolición',
    color: 'yellow',
    italic: false,
  })
  const lore2 = JSON.stringify({
    text: 'Colócalo y haz clic derecho para abrir el centro de control',
    color: 'gray',
    italic: false,
  })
  const lore3 = JSON.stringify({
    text: 'Allana y vende terreno o construcciones al 75%',
    color: 'green',
    italic: false,
  })
  return `${SURVEYOR_BLOCK}{builder_tables_surveyor:1b,display:{Name:${JSON.stringify(nameJson)},Lore:[${JSON.stringify(lore1)},${JSON.stringify(lore2)},${JSON.stringify(lore3)}]}}`
}

function surveyorToolItemSnbt1201() {
  const nameJson = JSON.stringify({
    text: 'Cinta de Topógrafo',
    color: 'aqua',
    bold: true,
    italic: false,
  })
  const lore1 = JSON.stringify({
    text: 'Herramienta de medición de obras',
    color: 'dark_aqua',
    italic: false,
  })
  const lore2 = JSON.stringify({
    text: 'Clic derecho: Marca Primer Punto y Segundo Punto',
    color: 'gray',
    italic: false,
  })
  const lore3 = JSON.stringify({
    text: 'Sin límite de tamaño para proyectos gigantes',
    color: 'gold',
    italic: false,
  })
  return `${SURVEYOR_TOOL_ITEM}{builder_tables_surveyor_tape:1b,Unbreakable:1b,HideFlags:4,display:{Name:${JSON.stringify(nameJson)},Lore:[${JSON.stringify(lore1)},${JSON.stringify(lore2)},${JSON.stringify(lore3)}]}}`
}

function bankCardItemSnbt1201() {
  const nameJson = JSON.stringify({
    text: 'Tarjeta Bancaria',
    color: 'gold',
    bold: true,
    italic: false,
  })
  const lore1 = JSON.stringify({
    text: 'Builder Tables Bank',
    color: 'dark_aqua',
    italic: false,
  })
  const lore2 = JSON.stringify({
    text: 'Haz clic derecho para abrir tu cuenta',
    color: 'gray',
    italic: false,
  })
  const lore3 = JSON.stringify({
    text: 'Genera 10% de interes diario (hasta 25k)',
    color: 'green',
    italic: false,
  })
  const lore4 = JSON.stringify({
    text: 'Llévala contigo para pagar construcciones grandes',
    color: 'dark_gray',
    italic: false,
  })
  return `${BANK_CARD_ITEM}{builder_tables_bank_card:1b,Unbreakable:1b,HideFlags:4,display:{Name:${JSON.stringify(nameJson)},Lore:[${JSON.stringify(lore1)},${JSON.stringify(lore2)},${JSON.stringify(lore3)},${JSON.stringify(lore4)}]}}`
}

function raycastPlace(foundFunction: string) {
  const lines = ['tag @s remove bt_ctrl_ray_hit']
  for (let step = 1; step <= 60; step += 1) {
    lines.push(
      'execute unless entity @s[tag=bt_ctrl_ray_hit] anchored eyes positioned ^ ^ ^' +
        (step / 10).toFixed(1) +
        ' align xyz if block ~ ~ ~ ' +
        CONTROLLER_BLOCK +
        ' run function ' +
        foundFunction,
    )
  }
  lines.push('tag @s remove bt_ctrl_ray_hit')
  return mcfunction(lines)
}

function surveyorRaycast(hitFunction: string) {
  const lines = ['tag @s remove bt_surv_ray_hit']
  for (let step = 4; step <= 160; step += 2) {
    const dist = (step / 10).toFixed(1)
    lines.push(
      'execute unless entity @s[tag=bt_surv_ray_hit] at @s anchored eyes positioned ^ ^ ^' +
        dist +
        ' align xyz unless block ~ ~ ~ air unless block ~ ~ ~ cave_air unless block ~ ~ ~ void_air run function ' +
        hitFunction,
    )
  }
  lines.push(
    'execute unless entity @s[tag=bt_surv_ray_hit] at @s anchored eyes positioned ^ ^ ^4.0 align xyz run function ' +
      hitFunction,
  )
  lines.push('tag @s remove bt_surv_ray_hit')
  return mcfunction(lines)
}

export function addLegacy1201Assets(
  put: TextFileWriter,
  putJson: JsonFileWriter,
  files: Record<string, Uint8Array>,
  structures: GeneratedStructure[],
) {
  putJson('data/minecraft/tags/functions/load.json', {
    values: [
      'builder_tables:init',
      'builder_tables_generated:init',
      'builder_tables_generated:controller_block/init',
      'builder_tables_generated:bank/init',
      'builder_tables_generated:surveyor/init',
    ],
  })
  putJson('data/minecraft/tags/functions/tick.json', {
    values: [
      'builder_tables:tick',
      'builder_tables_generated:bank/tick',
      'builder_tables_generated:surveyor/tick',
    ],
  })

  structures.forEach((structure) => {
    files[
      'data/builder_tables/structures/' + structure.analysis.id + '.nbt'
    ] = structure.construction
    structure.previewParts.forEach((part) => {
      files[
        'data/builder_tables_generated/structures/preview/' +
          structure.analysis.id +
          '/part_' +
          part.index +
          '.nbt'
      ] = part.template
    })
  })

  // 1. PREVIEW 3D (1.20.1 block_display + marker)
  const previewRoot = 'data/builder_tables_generated/functions/preview/'
  put(
    'data/builder_tables_generated/functions/init.mcfunction',
    mcfunction(['function builder_tables_generated:preview/clear']),
  )
  put(
    previewRoot + 'tick.mcfunction',
    mcfunction(['# Tick de previsualización mediante block_display directos en 1.20.1']),
  )
  put(
    previewRoot + 'clear.mcfunction',
    mcfunction([
      'kill @e[tag=bt_preview]',
      'kill @e[tag=bt_preview_anchor]',
      'kill @e[tag=bt_preview_stage]',
    ]),
  )

  structures.forEach((structure) => {
    const { analysis, blocks = [] } = structure
    const id = analysis.id

    for (let rotation = 0; rotation < 4; rotation += 1) {
      const quaternion = quaternions[rotation]
      const [ox, oy, oz] = rotatedBlockOffset(rotation)
      const lines: string[] = []

      blocks.forEach((block) => {
        const [rx, ry, rz] = rotatedCoords(
          block.pos[0],
          block.pos[1],
          block.pos[2],
          rotation,
        )
        const snbt = stateSnbt(block.state)
        lines.push(
          'summon minecraft:block_display ' +
            relative(rx + ox) +
            ' ' +
            relative(ry + oy) +
            ' ' +
            relative(rz + oz) +
            ' {block_state:' +
            snbt +
            ',Glowing:1b,transformation:{left_rotation:' +
            quaternion +
            ',right_rotation:[0.0f,0.0f,0.0f,1.0f],scale:[1.0f,1.0f,1.0f],translation:[0.0f,0.0f,0.0f]},Tags:["bt_preview"]}',
        )
      })
      if (!lines.length) {
        lines.push('# Sin bloques para mostrar en previsualización')
      }
      put(
        previewRoot + `spawn/${id}/rot${rotation}.mcfunction`,
        mcfunction(lines),
      )
    }

    const start = [
      'function builder_tables_generated:preview/clear',
      'execute unless score @s bt_rot_state matches 0..3 run scoreboard players set @s bt_rot_state 0',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_preview_anchor"]}',
      `execute if score @s bt_rot_state matches 0 at @e[tag=bt_preview_anchor,limit=1] run function builder_tables_generated:preview/spawn/${id}/rot0`,
      `execute if score @s bt_rot_state matches 1 at @e[tag=bt_preview_anchor,limit=1] run function builder_tables_generated:preview/spawn/${id}/rot1`,
      `execute if score @s bt_rot_state matches 2 at @e[tag=bt_preview_anchor,limit=1] run function builder_tables_generated:preview/spawn/${id}/rot2`,
      `execute if score @s bt_rot_state matches 3 at @e[tag=bt_preview_anchor,limit=1] run function builder_tables_generated:preview/spawn/${id}/rot3`,
      'tellraw @s ' +
        JSON.stringify({
          text: `[Preview] Previsualización 3D de ${analysis.name} generada (${blocks.length} bloques).`,
          color: 'aqua',
        }),
      'function builder_tables:controller/open',
    ]
    put(previewRoot + `start/${id}.mcfunction`, mcfunction(start))
  })

  // 2. RECIPES & CRAFTING REWARDS (1.20.1 knowledge_book pattern)
  putJson('data/builder_tables/recipes/planning_block.json', {
    type: 'minecraft:crafting_shapeless',
    category: 'equipment',
    ingredients: [{ item: CONTROLLER_BLOCK }, { item: 'minecraft:paper' }],
    result: { item: 'minecraft:knowledge_book', count: 1 },
  })
  putJson('data/builder_tables/recipes/bank_card.json', {
    type: 'minecraft:crafting_shapeless',
    category: 'equipment',
    ingredients: [
      { item: 'minecraft:paper' },
      { item: 'minecraft:emerald' },
      { item: 'minecraft:iron_ingot' },
      { item: 'minecraft:redstone' },
    ],
    result: { item: 'minecraft:knowledge_book', count: 1 },
  })
  putJson('data/builder_tables/recipes/surveyor_block.json', {
    type: 'minecraft:crafting_shaped',
    category: 'equipment',
    pattern: [' I ', 'INI', ' I '],
    key: {
      I: { item: 'minecraft:iron_ingot' },
      N: { item: 'minecraft:note_block' },
    },
    result: { item: 'minecraft:knowledge_book', count: 1 },
  })
  putJson('data/builder_tables/recipes/surveyor_tape.json', {
    type: 'minecraft:crafting_shapeless',
    category: 'equipment',
    ingredients: [
      { item: 'minecraft:compass' },
      { item: 'minecraft:string' },
      { item: 'minecraft:paper' },
    ],
    result: { item: 'minecraft:knowledge_book', count: 1 },
  })

  const craftItems = [
    { id: 'planning_block', fn: 'builder_tables:give_controller' },
    { id: 'bank_card', fn: 'builder_tables:give_card' },
    { id: 'surveyor_block', fn: 'builder_tables:give_surveyor_block_only' },
    { id: 'surveyor_tape', fn: 'builder_tables:give_tape' },
  ]
  craftItems.forEach(({ id, fn }) => {
    putJson(`data/builder_tables_generated/advancements/crafted_${id}.json`, {
      criteria: {
        crafted: {
          trigger: 'minecraft:recipe_unlocked',
          conditions: { recipe: `builder_tables:${id}` },
        },
      },
      rewards: { function: `builder_tables_generated:crafting/on_${id}` },
    })
    put(
      `data/builder_tables_generated/functions/crafting/on_${id}.mcfunction`,
      mcfunction([
        `advancement revoke @s only builder_tables_generated:crafted_${id}`,
        `recipe take @s builder_tables:${id}`,
        'clear @s minecraft:knowledge_book 1',
        `function ${fn}`,
      ]),
    )
  })

  put(
    'data/builder_tables/functions/give_controller.mcfunction',
    mcfunction([
      `give @s ${controllerItemSnbt1201()}`,
      'tellraw @s {"text":"[Builder Tables] Has recibido el Bloque de Planificación.","color":"aqua"}',
    ]),
  )
  put(
    'data/builder_tables/functions/give_card.mcfunction',
    mcfunction([
      `give @s ${bankCardItemSnbt1201()}`,
      'tellraw @s {"text":"[Banco] Has recibido tu Tarjeta Bancaria. Haz clic derecho con ella para abrir el banco.","color":"gold"}',
    ]),
  )
  put(
    'data/builder_tables/functions/give_surveyor_block_only.mcfunction',
    mcfunction([
      `give @s ${surveyorBlockItemSnbt1201()}`,
      'tellraw @s {"text":"[Topografía] Has recibido el Bloque de Topografía.","color":"gold"}',
    ]),
  )
  put(
    'data/builder_tables/functions/give_surveyor.mcfunction',
    mcfunction([
      `give @s ${surveyorBlockItemSnbt1201()}`,
      `give @s ${surveyorToolItemSnbt1201()}`,
      'tellraw @s {"text":"[Builder Tables] Has recibido el Bloque de Topografía y la Cinta de Medición.","color":"gold"}',
    ]),
  )
  put(
    'data/builder_tables/functions/give_tape.mcfunction',
    mcfunction([
      `give @s ${surveyorToolItemSnbt1201()}`,
      'tellraw @s {"text":"[Topografía] Cinta de medición entregada. Haz clic derecho en dos puntos del terreno.","color":"aqua"}',
    ]),
  )
  put(
    'data/builder_tables/functions/kit.mcfunction',
    mcfunction([
      'function builder_tables:give_controller',
      'function builder_tables:give_card',
      'function builder_tables:give_surveyor',
      'give @s minecraft:emerald_block 64',
    ]),
  )

  // 3. CONTROLLER BLOCK & INTERACTION ENTITIES
  const ctrlRoot = 'data/builder_tables_generated/functions/controller_block/'
  const anchor = '@e[type=minecraft:marker,tag=bt_plan_anchor,limit=1]'
  const ownedAnchor = `@e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1]`
  const foreignAnchor = `@e[type=minecraft:marker,tag=bt_plan_anchor,tag=!${PLAN_OWNER_MATCH_TAG},limit=1]`
  const onlineAnchor = `@e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_ONLINE_TAG},limit=1]`
  const newAnchor = `@e[type=minecraft:marker,tag=${NEW_PLAN_ANCHOR_TAG},limit=1]`

  put(
    ctrlRoot + 'owner/capture.mcfunction',
    mcfunction(
      OWNER_OBJECTIVES.map(
        (objective, index) =>
          `execute store result score @s ${objective} run data get entity @s UUID[${index}]`,
      ),
    ),
  )
  put(
    ctrlRoot + 'owner/check_plan.mcfunction',
    mcfunction([
      'function builder_tables_generated:controller_block/owner/capture',
      'tag @a remove ' + OWNER_CHECK_TAG,
      'tag @s add ' + OWNER_CHECK_TAG,
      `tag @e[type=minecraft:marker,tag=bt_plan_anchor] remove ${PLAN_OWNER_MATCH_TAG}`,
      `execute as @e[type=minecraft:marker,tag=bt_plan_anchor] ${ownerMatchConditions('@a[tag=' + OWNER_CHECK_TAG + ',limit=1]')} run tag @s add ${PLAN_OWNER_MATCH_TAG}`,
      'tag @s remove ' + OWNER_CHECK_TAG,
    ]),
  )
  put(
    ctrlRoot + 'owner/mark_online.mcfunction',
    mcfunction([
      `execute if entity ${anchor} ${ownerMatchConditions(anchor)} run tag ${anchor} add ${PLAN_OWNER_ONLINE_TAG}`,
    ]),
  )
  put(
    ctrlRoot + 'owner/validate_online.mcfunction',
    mcfunction([
      `tag @e[type=minecraft:marker,tag=bt_plan_anchor] remove ${PLAN_OWNER_ONLINE_TAG}`,
      'execute as @a run function builder_tables_generated:controller_block/owner/mark_online',
      `execute if entity ${anchor} unless entity ${onlineAnchor} run function builder_tables_generated:controller_block/remove_anchor`,
    ]),
  )

  put(
    'data/builder_tables/functions/init.mcfunction',
    mcfunction([
      'scoreboard objectives add bt_trigger trigger',
      'scoreboard objectives add bt_undo trigger',
      'scoreboard objectives add bt_rot trigger',
      'scoreboard objectives add bt_book trigger',
      'scoreboard objectives add bt_active dummy',
      'scoreboard objectives add bt_select trigger',
      'scoreboard objectives add bt_exit trigger',
      'scoreboard objectives add bt_menu trigger',
      'scoreboard objectives add bt_rot_state dummy',
      'scoreboard objectives add bt_price dummy',
      'scoreboard objectives add bt_emeralds dummy',
      'scoreboard objectives add bt_emerald_blocks dummy',
      'scoreboard objectives add bt_balance dummy',
      'scoreboard objectives add bt_remaining dummy',
      'scoreboard objectives add bt_blocks_to_pay dummy',
      'scoreboard objectives add bt_change dummy',
      'scoreboard objectives add bt_note_used minecraft.used:minecraft.note_block',
      'scoreboard objectives add bt_pickup_ctrl trigger',
      'scoreboard objectives add bt_pickup_surv trigger',
      'scoreboard players set #nine bt_price 9',
      'execute as @a unless score @s bt_rot_state matches 0..3 run scoreboard players set @s bt_rot_state 0',
      'execute as @a unless score @s bt_active matches 0.. run scoreboard players set @s bt_active 0',
      'tellraw @a ["",{"text":"[Builder Tables 1.20.1] ","color":"gold","bold":true},{"text":"Datapack cargado correctamente.","color":"green"}]',
    ]),
  )

  put(
    ctrlRoot + 'init.mcfunction',
    mcfunction([
      ...CONFIRM_OBJECTIVES.map((o) => `scoreboard objectives add ${o} trigger`),
      ...OWNER_OBJECTIVES.map((o) => `scoreboard objectives add ${o} dummy`),
      'advancement revoke @a only builder_tables_generated:placed_controller',
      'advancement revoke @a only builder_tables_generated:interacted_block',
    ]),
  )

  put(
    ctrlRoot + 'clear_preview.mcfunction',
    mcfunction([
      'function builder_tables_generated:preview/clear',
      'scoreboard players set @a bt_active 0',
      'scoreboard players set @a bt_rot_state 0',
    ]),
  )
  put(
    ctrlRoot + 'remove_anchor.mcfunction',
    mcfunction([
      'function builder_tables_generated:preview/clear',
      'execute at @e[type=minecraft:marker,tag=bt_plan_anchor] run kill @e[type=minecraft:interaction,tag=bt_ctrl_interact,distance=..1]',
      'kill @e[type=minecraft:marker,tag=bt_plan_anchor]',
      'scoreboard players set @a bt_active 0',
      'scoreboard players set @a bt_rot_state 0',
    ]),
  )
  put(
    ctrlRoot + 'validate.mcfunction',
    mcfunction([
      `execute as ${anchor} at @s unless block ~ ~ ~ ${CONTROLLER_BLOCK} run function builder_tables_generated:controller_block/remove_anchor`,
      `execute if entity ${anchor} run function builder_tables_generated:controller_block/owner/validate_online`,
      `execute as @e[type=minecraft:marker,tag=bt_surveyor_anchor] at @s unless block ~ ~ ~ ${SURVEYOR_BLOCK} run kill @e[type=minecraft:interaction,tag=bt_surv_interact,distance=..1]`,
      `execute as @e[type=minecraft:marker,tag=bt_surveyor_anchor] at @s unless block ~ ~ ~ ${SURVEYOR_BLOCK} run kill @s`,
    ]),
  )
  put(
    ctrlRoot + 'refresh.mcfunction',
    mcfunction([
      'function builder_tables_generated:controller_block/owner/check_plan',
      `execute unless entity ${ownedAnchor} run return 0`,
      ...structures.map(
        (structure, index) =>
          `execute if score @s bt_active matches ${index + 1} if entity ${ownedAnchor} at ${ownedAnchor} run function builder_tables_generated:preview/start/${structure.analysis.id}`,
      ),
    ]),
  )

  put(
    ctrlRoot + 'ray_place.mcfunction',
    raycastPlace('builder_tables_generated:controller_block/found_place'),
  )
  put(
    ctrlRoot + 'placed.mcfunction',
    mcfunction([
      'scoreboard players reset @s bt_note_used',
      'advancement revoke @s only builder_tables_generated:placed_controller',
      'execute if entity @s[nbt={SelectedItem:{id:"minecraft:note_block",tag:{builder_tables_controller:1b}}}] run tag @s add bt_holding_controller',
      'execute if entity @s[nbt={Inventory:[{Slot:-106b,id:"minecraft:note_block",tag:{builder_tables_controller:1b}}]}] run tag @s add bt_holding_controller',
      'execute if entity @s[nbt={SelectedItem:{id:"minecraft:note_block",tag:{builder_tables_surveyor:1b}}}] run tag @s add bt_holding_surveyor',
      'execute if entity @s[nbt={Inventory:[{Slot:-106b,id:"minecraft:note_block",tag:{builder_tables_surveyor:1b}}]}] run tag @s add bt_holding_surveyor',
      'execute if entity @s[tag=bt_holding_controller] at @s run function builder_tables_generated:controller_block/ray_place',
      'execute if entity @s[tag=bt_holding_surveyor] unless entity @s[tag=bt_holding_controller] at @s run function builder_tables_generated:controller_block/ray_place',
      'tag @s remove bt_holding_surveyor',
      'tag @s remove bt_holding_controller',
    ]),
  )

  put(
    ctrlRoot + 'found_place.mcfunction',
    mcfunction([
      'tag @s add bt_ctrl_ray_hit',
      'execute if entity @s[tag=bt_holding_surveyor] run function builder_tables_generated:surveyor/placed',
      'execute if entity @s[tag=bt_holding_surveyor] run return 1',
      'execute unless entity @s[tag=bt_holding_controller] run return 0',
      'function builder_tables_generated:controller_block/owner/check_plan',
      `execute if entity ${foreignAnchor} run tellraw @s {"text":"[Builder Tables] Otro jugador ya está usando un Bloque de Planificación.","color":"red"}`,
      `execute if entity ${foreignAnchor} run setblock ~ ~ ~ air`,
      `execute if entity ${foreignAnchor} run function builder_tables:give_controller`,
      `execute if entity ${foreignAnchor} run return 0`,
      'function builder_tables_generated:controller_block/remove_anchor',
      'function builder_tables_generated:controller_block/owner/capture',
      `summon minecraft:marker ~ ~ ~ {Tags:["bt_plan_anchor","${NEW_PLAN_ANCHOR_TAG}"]}`,
      'summon minecraft:interaction ~0.5 ~-0.02 ~0.5 {width:1.05f,height:1.05f,response:1b,Tags:["bt_interact","bt_ctrl_interact"]}',
      ...copyOwnerScores(newAnchor),
      `tag ${newAnchor} remove ${NEW_PLAN_ANCHOR_TAG}`,
      'playsound minecraft:block.note_block.pling player @s ~ ~ ~ 1 1.5',
      'tellraw @s ["",{"text":"[Builder Tables] ","color":"gold","bold":true},{"text":"Bloque de Planificación colocado. Haz clic derecho sobre él o pulsa ","color":"aqua"},{"text":"[ 📐 ABRIR CATÁLOGO ]","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_menu set 1"},"hoverEvent":{"action":"show_text","contents":"Abrir catálogo de construcciones"}}]',
    ]),
  )

  put(
    ctrlRoot + 'on_interacted.mcfunction',
    mcfunction([
      'advancement revoke @s only builder_tables_generated:interacted_block',
      'execute as @e[type=minecraft:interaction,tag=bt_interact,distance=..8] if data entity @s interaction at @s run function builder_tables_generated:controller_block/dispatch_interaction',
    ]),
  )
  put(
    ctrlRoot + 'dispatch_interaction.mcfunction',
    mcfunction([
      'execute if data entity @s attack if entity @s[tag=bt_surv_interact] as @p run function builder_tables_generated:surveyor/pickup_block',
      'execute if data entity @s attack if entity @s[tag=bt_ctrl_interact] as @p run function builder_tables_generated:controller_block/pickup_block',
      'data remove entity @s attack',
      'execute if data entity @s interaction if entity @s[tag=bt_surv_interact] as @p run function builder_tables_generated:surveyor/open',
      'execute if data entity @s interaction if entity @s[tag=bt_ctrl_interact] as @p run function builder_tables_generated:controller_block/use_controller',
      'data remove entity @s interaction',
    ]),
  )
  put(
    ctrlRoot + 'pickup_block.mcfunction',
    mcfunction([
      'function builder_tables_generated:controller_block/owner/check_plan',
      `execute if entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=!${PLAN_OWNER_MATCH_TAG},limit=1] run tellraw @s {"text":"[Builder Tables] Este Bloque de Planificación pertenece a otro jugador.","color":"red"}`,
      `execute if entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=!${PLAN_OWNER_MATCH_TAG},limit=1] run return 0`,
      `execute unless entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run tellraw @s {"text":"[Builder Tables] No tienes un Bloque de Planificación colocado.","color":"red"}`,
      `execute unless entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run return 0`,
      `execute at @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run setblock ~ ~ ~ air destroy`,
      `execute at @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run kill @e[type=minecraft:item,nbt={Item:{id:"minecraft:note_block"}},distance=..2]`,
      'function builder_tables_generated:controller_block/remove_anchor',
      'function builder_tables:give_controller',
      'playsound minecraft:entity.item.pickup player @s ~ ~ ~ 1 1.2',
    ]),
  )
  put(
    ctrlRoot + 'use_controller.mcfunction',
    mcfunction([
      'function builder_tables_generated:controller_block/owner/check_plan',
      `execute if entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=!${PLAN_OWNER_MATCH_TAG},limit=1] run tellraw @s {"text":"[Builder Tables] Este Bloque de Planificación pertenece a otro jugador.","color":"red"}`,
      `execute if entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run playsound minecraft:block.note_block.bit player @s ~ ~ ~ 1 1.4`,
      `execute if entity @e[type=minecraft:marker,tag=bt_plan_anchor,tag=${PLAN_OWNER_MATCH_TAG},limit=1] run function builder_tables:controller/open`,
    ]),
  )

  putJson('data/builder_tables_generated/advancements/placed_controller.json', {
    criteria: {
      place_controller: {
        trigger: 'minecraft:placed_block',
      },
    },
    rewards: {
      function: 'builder_tables_generated:controller_block/placed',
    },
  })
  putJson('data/builder_tables_generated/advancements/interacted_block.json', {
    criteria: {
      click_interaction: {
        trigger: 'minecraft:player_interacted_with_entity',
        conditions: {
          entity: {
            type: 'minecraft:interaction',
            nbt: '{Tags:["bt_interact"]}',
          },
        },
      },
    },
    rewards: {
      function: 'builder_tables_generated:controller_block/on_interacted',
    },
  })

  // 4. CHAT MENUS FOR 1.20.1
  const catalogButtons = structures.map((s, idx) => {
    const plan = idx + 1
    const { name, size, count, price } = s.analysis
    return {
      text: `[ 🏠 ${name} (${price}♦) ]`,
      color: 'aqua',
      bold: true,
      clickEvent: {
        action: 'run_command',
        value: `/trigger bt_select set ${plan}`,
      },
      hoverEvent: {
        action: 'show_text',
        contents: `${name}\nDimensiones: ${size.join('x')}\nBloques: ${count}\nPrecio: ${price} esmeraldas\nClic para previsualizar en 3D`,
      },
    }
  })

  const catalogLines = [
    'tellraw @s ["",{"text":"========== ","color":"dark_gray"},{"text":"[ PLANOS DE CONSTRUCCIÓN ]","color":"gold","bold":true},{"text":" ==========","color":"dark_gray"}]',
    'tellraw @s {"text":"Selecciona una construcción para ver su holograma 3D:","color":"yellow"}',
  ]
  catalogButtons.forEach((btn) => {
    catalogLines.push(
      `tellraw @s ["",{"text":" • ","color":"gray"},${JSON.stringify(btn)}]`,
    )
  })
  catalogLines.push(
    'tellraw @s ["",{"text":" • ","color":"gray"},' +
      JSON.stringify({
        text: '[ 📦 RECOGER BLOQUE DE PLANIFICACIÓN ]',
        color: 'red',
        bold: true,
        clickEvent: {
          action: 'run_command',
          value: '/trigger bt_pickup_ctrl set 1',
        },
        hoverEvent: {
          action: 'show_text',
          contents:
            'Quitar el bloque del suelo y devolverlo a tu inventario (también puedes darle clic izquierdo)',
        },
      }) +
      ']',
  )
  catalogLines.push(
    'tellraw @s {"text":"====================================================","color":"dark_gray"}',
  )
  put(
    'data/builder_tables/functions/controller/menu_catalogo.mcfunction',
    mcfunction(catalogLines),
  )

  structures.forEach((s, idx) => {
    const plan = idx + 1
    const { id, name, size, count, price } = s.analysis
    const planMenu = [
      'tellraw @s ["",{"text":"========== ","color":"dark_gray"},{"text":' +
        JSON.stringify(`[ PLANO: ${name} ]`) +
        ',"color":"gold","bold":true},{"text":" ==========","color":"dark_gray"}]',
      'tellraw @s ' +
        JSON.stringify({
          text: `Dimensiones: ${size.join(' x ')} | Bloques: ${count} | Precio: ${price} esmeraldas`,
          color: 'gray',
        }),
      'tellraw @s ["",' +
        JSON.stringify({
          text: '[ 🔄 ROTAR 90° ]',
          color: 'yellow',
          bold: true,
          clickEvent: { action: 'run_command', value: '/trigger bt_rot add 1' },
          hoverEvent: {
            action: 'show_text',
            contents: 'Rotar holograma 90 grados',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: `[ 🔨 CONSTRUIR (${price}♦) ]`,
          color: 'green',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: `/trigger bt_confirm1 set ${plan}`,
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Iniciar confirmación de construcción',
          },
        }) +
        ']',
      'tellraw @s ["",' +
        JSON.stringify({
          text: '[ 📖 LIBRO RECETA ]',
          color: 'aqua',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: `/trigger bt_book set ${plan}`,
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Recibir libro con lista de materiales',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ ↩ DESHACER (UNDO) ]',
          color: 'red',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: `/trigger bt_undo set ${plan}`,
          },
          hoverEvent: {
            action: 'show_text',
            contents:
              'Demoler última construcción de este plano y recuperar esmeraldas',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ ✕ CAMBIAR PLANO ]',
          color: 'gray',
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_exit set 1',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Quitar previsualización y volver al catálogo',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ 📦 RECOGER BLOQUE ]',
          color: 'gold',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_pickup_ctrl set 1',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Quitar el bloque del suelo y devolverlo a tu inventario',
          },
        }) +
        ']',
      'tellraw @s {"text":"====================================================","color":"dark_gray"}',
    ]
    put(
      `data/builder_tables/functions/controller/menu_plan_${id}.mcfunction`,
      mcfunction(planMenu),
    )
  })

  // 5. PAYMENT WITHOUT MACROS (Binary decomposition for 1.20.1)
  const binarySteps = [1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 1]
  put(
    'data/builder_tables_generated/functions/payment/consume_blocks.mcfunction',
    mcfunction(
      binarySteps.flatMap((n) => [
        `execute if score @s bt_blocks_to_pay matches ${n}.. run clear @s minecraft:emerald_block ${n}`,
        `execute if score @s bt_blocks_to_pay matches ${n}.. run scoreboard players remove @s bt_blocks_to_pay ${n}`,
      ]),
    ),
  )
  put(
    'data/builder_tables_generated/functions/payment/give_change.mcfunction',
    mcfunction(
      binarySteps.flatMap((n) => [
        `execute if score @s bt_change matches ${n}.. run give @s minecraft:emerald ${n}`,
        `execute if score @s bt_change matches ${n}.. run scoreboard players remove @s bt_change ${n}`,
      ]),
    ),
  )

  // 6. DYNAMIC FUNCTIONS
  const triggers: string[] = []
  const recipes: string[] = []

  structures.forEach((structure, index) => {
    const plan = index + 1
    const { analysis } = structure
    const { id, name, price } = analysis

    put(
      `data/builder_tables/functions/dynamic/build_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo.',
          'Este Bloque de Planificación pertenece a otro jugador.',
        ),
        `execute at ${OWNED_PLAN_ANCHOR} unless block ~ ~ ~ ${CONTROLLER_BLOCK} run tellraw @s ${chat('El Bloque de Planificación ya no existe.', 'red')}`,
        `execute at ${OWNED_PLAN_ANCHOR} if block ~ ~ ~ ${CONTROLLER_BLOCK} run function builder_tables:dynamic/build_do_${id}`,
      ]),
    )

    const undoAnchors = `@e[type=minecraft:marker,tag=bt_anchor_${id},tag=${OWNED_UNDO_ANCHOR_TAG}]`
    const matchedUndoAnchors = `@e[type=minecraft:marker,tag=bt_anchor_${id},tag=${OWNED_UNDO_ANCHOR_TAG},tag=${UNDO_OWNER_MATCH_TAG}]`
    const newUndoAnchor = `@e[type=minecraft:marker,tag=${NEW_UNDO_ANCHOR_TAG},limit=1]`

    put(
      `data/builder_tables/functions/dynamic/build_do_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo.',
          'Este Bloque de Planificación pertenece a otro jugador.',
        ),
        ...ownerMatch(undoAnchors, UNDO_OWNER_MATCH_TAG),
        'function builder_tables_generated:preview/clear',
        `kill ${matchedUndoAnchors}`,
        'execute unless score @s bt_rot_state matches 0.. run scoreboard players set @s bt_rot_state 0',
        `execute if score @s bt_rot_state matches 0 run summon minecraft:marker ~ ~ ~ {Tags:["bt_anchor","${OWNED_UNDO_ANCHOR_TAG}","${NEW_UNDO_ANCHOR_TAG}","bt_anchor_${id}","bt_rot0"]}`,
        `execute if score @s bt_rot_state matches 1 run summon minecraft:marker ~ ~ ~ {Tags:["bt_anchor","${OWNED_UNDO_ANCHOR_TAG}","${NEW_UNDO_ANCHOR_TAG}","bt_anchor_${id}","bt_rot1"]}`,
        `execute if score @s bt_rot_state matches 2 run summon minecraft:marker ~ ~ ~ {Tags:["bt_anchor","${OWNED_UNDO_ANCHOR_TAG}","${NEW_UNDO_ANCHOR_TAG}","bt_anchor_${id}","bt_rot2"]}`,
        `execute if score @s bt_rot_state matches 3 run summon minecraft:marker ~ ~ ~ {Tags:["bt_anchor","${OWNED_UNDO_ANCHOR_TAG}","${NEW_UNDO_ANCHOR_TAG}","bt_anchor_${id}","bt_rot3"]}`,
        ...copyOwnerScores(newUndoAnchor),
        `tag ${newUndoAnchor} remove ${NEW_UNDO_ANCHOR_TAG}`,
        'setblock ~ ~ ~ air',
        `execute if score @s bt_rot_state matches 0 run place template builder_tables:${id} ~ ~ ~ none`,
        `execute if score @s bt_rot_state matches 1 run place template builder_tables:${id} ~ ~ ~ clockwise_90`,
        `execute if score @s bt_rot_state matches 2 run place template builder_tables:${id} ~ ~ ~ 180`,
        `execute if score @s bt_rot_state matches 3 run place template builder_tables:${id} ~ ~ ~ counterclockwise_90`,
        'particle minecraft:cloud ~ ~1 ~ 1 1 1 0.1 100',
        'playsound minecraft:block.anvil.use player @a ~ ~ ~',
        `tellraw @s ["",{"text":"[Builder Tables] ","color":"gold","bold":true},{"text":"Estructura '${name}' construida con éxito. ","color":"green"},{"text":"[ ↩ DESHACER (UNDO) ]","color":"red","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_undo set ${plan}"},"hoverEvent":{"action":"show_text","contents":"Deshacer construcción y recuperar esmeraldas"}}]`,
        'function builder_tables_generated:controller_block/remove_anchor',
      ]),
    )

    const rotations: Rotation[] = [0, 1, 2, 3]
    const clears = rotations.flatMap((rotation) => {
      const rotAnchor = `@e[type=minecraft:marker,tag=bt_anchor_${id},tag=${OWNED_UNDO_ANCHOR_TAG},tag=${UNDO_OWNER_MATCH_TAG},tag=bt_rot${rotation}]`
      const atRotAnchor = `@e[type=minecraft:marker,tag=bt_anchor_${id},tag=${OWNED_UNDO_ANCHOR_TAG},tag=${UNDO_OWNER_MATCH_TAG},tag=bt_rot${rotation},limit=1]`
      return splitStructureRegions(analysis.size).map((region) => {
        const { from, to } = rotatedFillBounds(region, rotation)
        const fill = `fill ${from.map(relative).join(' ')} ${to.map(relative).join(' ')} air replace`
        return `execute if entity ${rotAnchor} at ${atRotAnchor} run ${fill}`
      })
    })

    put(
      `data/builder_tables/functions/dynamic/undo_${id}.mcfunction`,
      mcfunction([
        ...ownerMatch(undoAnchors, UNDO_OWNER_MATCH_TAG),
        `execute unless entity ${matchedUndoAnchors} run tellraw @s ${chat('No hay una construcción reciente de este plano que puedas deshacer.', 'red')}`,
        `execute unless entity ${matchedUndoAnchors} run return 0`,
        ...clears,
        `execute store result score @s bt_has_card run clear @s ${BANK_CARD_ITEM}{builder_tables_bank_card:1b} 0`,
        `execute if score @s bt_has_card matches 1.. run scoreboard players add @s bt_bank ${price}`,
        `execute if score @s bt_has_card matches 1.. run tellraw @s ${chat(`[Banco] Se han devuelto ${price} esmeraldas a tu Tarjeta Bancaria.`, 'green')}`,
        `execute unless score @s bt_has_card matches 1.. run scoreboard players set @s bt_change ${price}`,
        'execute unless score @s bt_has_card matches 1.. run function builder_tables_generated:payment/give_change',
        `tellraw @a ${chat(`Estructura '${name}' retirada y ${price} esmeraldas devueltas.`, 'yellow')}`,
        `kill ${matchedUndoAnchors}`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/pay_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo. No se cobró nada.',
          'Este Bloque de Planificación pertenece a otro jugador. No se cobró nada.',
        ),
        'scoreboard players set #nine bt_price 9',
        `scoreboard players set @s bt_price ${price}`,
        'execute store result score @s bt_emeralds run clear @s minecraft:emerald 0',
        'execute store result score @s bt_emerald_blocks run clear @s minecraft:emerald_block 0',
        'scoreboard players operation @s bt_balance = @s bt_emeralds',
        'scoreboard players operation @s bt_remaining = @s bt_emerald_blocks',
        'scoreboard players operation @s bt_remaining *= #nine bt_price',
        'scoreboard players operation @s bt_balance += @s bt_remaining',
        `execute store result score @s bt_has_card run clear @s ${BANK_CARD_ITEM}{builder_tables_bank_card:1b} 0`,
        'execute if score @s bt_has_card matches 1.. run scoreboard players operation @s bt_balance += @s bt_bank',
        `execute at ${OWNED_PLAN_ANCHOR} unless block ~ ~ ~ ${CONTROLLER_BLOCK} run tellraw @s ${chat('El Bloque de Planificación ya no existe. No se cobró nada.', 'red')}`,
        `execute at ${OWNED_PLAN_ANCHOR} if block ~ ~ ~ ${CONTROLLER_BLOCK} if score @s bt_balance matches ..${price - 1} if score @s bt_has_card matches 0 if score @s bt_bank matches 1.. run tellraw @s ${chat('No tienes suficientes esmeraldas en inventario. ¡Lleva tu Tarjeta Bancaria contigo para autorizar tu saldo bancario!', 'gold')}`,
        `execute at ${OWNED_PLAN_ANCHOR} if block ~ ~ ~ ${CONTROLLER_BLOCK} if score @s bt_balance matches ..${price - 1} run tellraw @s ${chat(`No tienes suficientes esmeraldas. Precio: ${price}.`, 'red')}`,
        `execute at ${OWNED_PLAN_ANCHOR} if block ~ ~ ~ ${CONTROLLER_BLOCK} if score @s bt_balance matches ${price}.. run function builder_tables:dynamic/charge_${id}`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/charge_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo. No se cobró nada.',
          'Este Bloque de Planificación pertenece a otro jugador. No se cobró nada.',
        ),
        `execute if score @s bt_has_card matches 1.. if score @s bt_bank matches 1.. run function builder_tables_generated:bank/charge_${id}`,
        `execute if score @s bt_emeralds >= @s bt_price run clear @s minecraft:emerald ${price}`,
        `execute if score @s bt_emeralds >= @s bt_price run function builder_tables:dynamic/build_${id}`,
        `execute unless score @s bt_emeralds >= @s bt_price run function builder_tables:dynamic/charge_blocks_${id}`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/charge_blocks_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo. No se cobró nada.',
          'Este Bloque de Planificación pertenece a otro jugador. No se cobró nada.',
        ),
        'scoreboard players operation @s bt_remaining = @s bt_price',
        'scoreboard players operation @s bt_remaining -= @s bt_emeralds',
        'clear @s minecraft:emerald',
        'scoreboard players operation @s bt_blocks_to_pay = @s bt_remaining',
        'scoreboard players add @s bt_blocks_to_pay 8',
        'scoreboard players operation @s bt_blocks_to_pay /= #nine bt_price',
        'scoreboard players operation @s bt_change = @s bt_blocks_to_pay',
        'scoreboard players operation @s bt_change *= #nine bt_price',
        'scoreboard players operation @s bt_change -= @s bt_remaining',
        'function builder_tables_generated:payment/consume_blocks',
        'execute if score @s bt_change matches 1.. run function builder_tables_generated:payment/give_change',
        `function builder_tables:dynamic/build_${id}`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/select_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo.',
          'Este Bloque de Planificación pertenece a otro jugador.',
        ),
        `scoreboard players set @s bt_active ${plan}`,
        `execute at ${OWNED_PLAN_ANCHOR} run function builder_tables_generated:preview/start/${id}`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/confirm_1_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo.',
          'Este Bloque de Planificación pertenece a otro jugador.',
        ),
        `execute if score @s bt_active matches ${plan} run tellraw @s ["",{"text":"[Confirmación 1/2] ","color":"gold","bold":true},{"text":"¿Construir ${name} por ${price} esmeraldas? ","color":"yellow"},{"text":"[ ✔ CONTINUAR (1/2) ]","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_confirm2 set ${plan}"},"hoverEvent":{"action":"show_text","contents":"Ir a confirmación final"}}]`,
      ]),
    )

    put(
      `data/builder_tables/functions/dynamic/confirm_2_${id}.mcfunction`,
      mcfunction([
        ...planOwnerGuard(
          'No hay un Bloque de Planificación activo.',
          'Este Bloque de Planificación pertenece a otro jugador.',
        ),
        `execute if score @s bt_active matches ${plan} run tellraw @s ["",{"text":"[Confirmación Final 2/2] ","color":"red","bold":true},{"text":"Se cobrarán ${price} esmeraldas y se colocará ${name}. ","color":"yellow"},{"text":"[ 🔨 CONSTRUIR DEFINITIVAMENTE ]","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_trigger set ${plan}"},"hoverEvent":{"action":"show_text","contents":"Pagar y construir ahora"}}]`,
      ]),
    )

    triggers.push(
      `execute as @a[scores={bt_trigger=${plan}}] run function builder_tables:dynamic/pay_${id}`,
      `execute as @a[scores={bt_undo=${plan}}] run function builder_tables:dynamic/undo_${id}`,
    )

    const pageJson = JSON.stringify({
      text:
        `${name}\nPrecio: ${price} esmeraldas\n\nMateriales:\n` +
        analysis.materials
          .slice(0, 12)
          .map((m) => `• ${m.name.replace('minecraft:', '')} x${m.count}`)
          .join('\n'),
    })
    recipes.push(
      `execute if score @s bt_book matches ${plan} run give @s minecraft:written_book{title:${JSON.stringify('Receta ' + id)},author:"Builder Tables",pages:[${JSON.stringify(pageJson)}]}`,
    )
  })

  put(
    'data/builder_tables/functions/dynamic_triggers.mcfunction',
    mcfunction([
      ...triggers,
      'scoreboard players reset @a[scores={bt_trigger=1..}] bt_trigger',
      'scoreboard players reset @a[scores={bt_undo=1..}] bt_undo',
    ]),
  )
  put(
    'data/builder_tables/functions/give_recipe.mcfunction',
    mcfunction(recipes),
  )

  const opens = [
    ...planOwnerGuard(
      'Coloca un Bloque de Planificación y haz clic en él.',
      'Este Bloque de Planificación pertenece a otro jugador.',
    ),
    'execute if score @s bt_active matches 0 run function builder_tables:controller/menu_catalogo',
    ...structures.map(
      (s, idx) =>
        `execute if score @s bt_active matches ${idx + 1} run function builder_tables:controller/menu_plan_${s.analysis.id}`,
    ),
  ]
  put(
    'data/builder_tables/functions/controller/open.mcfunction',
    mcfunction(opens),
  )
  put(
    'data/builder_tables/functions/controller/exit.mcfunction',
    mcfunction([
      ...planOwnerGuard(
        'No hay un Bloque de Planificación activo.',
        'Este Bloque de Planificación pertenece a otro jugador.',
      ),
      'function builder_tables_generated:controller_block/clear_preview',
      'function builder_tables:controller/menu_catalogo',
    ]),
  )
  put(
    ctrlRoot + 'give_recipe.mcfunction',
    mcfunction([
      ...planOwnerGuard(
        'No hay un Bloque de Planificación activo.',
        'Este Bloque de Planificación pertenece a otro jugador.',
      ),
      'function builder_tables:give_recipe',
    ]),
  )
  put(
    ctrlRoot + 'rotate.mcfunction',
    mcfunction([
      ...planOwnerGuard(
        'No hay un Bloque de Planificación activo.',
        'Este Bloque de Planificación pertenece a otro jugador.',
      ),
      'scoreboard players add @s bt_rot_state 1',
      'execute if score @s bt_rot_state matches 4.. run scoreboard players set @s bt_rot_state 0',
      'execute if score @s bt_rot_state matches 0 run title @s actionbar {"text":"Rotacion: 0 grados","color":"aqua"}',
      'execute if score @s bt_rot_state matches 1 run title @s actionbar {"text":"Rotacion: 90 grados","color":"aqua"}',
      'execute if score @s bt_rot_state matches 2 run title @s actionbar {"text":"Rotacion: 180 grados","color":"aqua"}',
      'execute if score @s bt_rot_state matches 3 run title @s actionbar {"text":"Rotacion: 270 grados","color":"aqua"}',
      'execute if score @s bt_active matches 1.. run function builder_tables_generated:controller_block/refresh',
    ]),
  )
  put(
    'data/builder_tables/functions/rotar.mcfunction',
    mcfunction([
      'execute as @a[scores={bt_rot=1..}] run function builder_tables_generated:controller_block/rotate',
      'scoreboard players reset @a[scores={bt_rot=1..}] bt_rot',
    ]),
  )

  const mainTick = [
    'execute as @a[scores={bt_note_used=1..}] at @s run function builder_tables_generated:controller_block/placed',
    'tag @a remove bt_holding_controller',
    'tag @a remove bt_holding_surveyor',
    'execute as @a[nbt={SelectedItem:{id:"minecraft:note_block",tag:{builder_tables_controller:1b}}}] run tag @s add bt_holding_controller',
    'execute as @a[nbt={Inventory:[{Slot:-106b,id:"minecraft:note_block",tag:{builder_tables_controller:1b}}]}] run tag @s add bt_holding_controller',
    'execute as @a[nbt={SelectedItem:{id:"minecraft:note_block",tag:{builder_tables_surveyor:1b}}}] run tag @s add bt_holding_surveyor',
    'execute as @a[nbt={Inventory:[{Slot:-106b,id:"minecraft:note_block",tag:{builder_tables_surveyor:1b}}]}] run tag @s add bt_holding_surveyor',
    'execute as @e[type=minecraft:interaction,tag=bt_interact] if data entity @s interaction at @s run function builder_tables_generated:controller_block/dispatch_interaction',
    'execute as @e[type=minecraft:interaction,tag=bt_interact] if data entity @s attack at @s run function builder_tables_generated:controller_block/dispatch_interaction',
    'function builder_tables_generated:controller_block/validate',
    'execute as @a unless score @s bt_rot_state matches 0.. run scoreboard players set @s bt_rot_state 0',
    'scoreboard players enable @a bt_trigger',
    'scoreboard players enable @a bt_undo',
    'scoreboard players enable @a bt_rot',
    'scoreboard players enable @a bt_book',
    'scoreboard players enable @a bt_select',
    'scoreboard players enable @a bt_exit',
    'scoreboard players enable @a bt_menu',
    'scoreboard players enable @a bt_pickup_ctrl',
    'scoreboard players enable @a bt_pickup_surv',
    'execute as @a[scores={bt_pickup_ctrl=1..}] at @s run function builder_tables_generated:controller_block/pickup_block',
    'scoreboard players reset @a[scores={bt_pickup_ctrl=1..}] bt_pickup_ctrl',
    'execute as @a[scores={bt_pickup_surv=1..}] at @s run function builder_tables_generated:surveyor/pickup_block',
    'scoreboard players reset @a[scores={bt_pickup_surv=1..}] bt_pickup_surv',
    ...CONFIRM_OBJECTIVES.map((o) => `scoreboard players enable @a ${o}`),
    ...structures.map(
      (s, idx) =>
        `execute as @a[scores={bt_select=${idx + 1}}] run function builder_tables:dynamic/select_${s.analysis.id}`,
    ),
    'scoreboard players reset @a[scores={bt_select=1..}] bt_select',
    ...structures.map(
      (s, idx) =>
        `execute as @a[scores={bt_confirm1=${idx + 1}}] run function builder_tables:dynamic/confirm_1_${s.analysis.id}`,
    ),
    'scoreboard players reset @a[scores={bt_confirm1=1..}] bt_confirm1',
    ...structures.map(
      (s, idx) =>
        `execute as @a[scores={bt_confirm2=${idx + 1}}] run function builder_tables:dynamic/confirm_2_${s.analysis.id}`,
    ),
    'scoreboard players reset @a[scores={bt_confirm2=1..}] bt_confirm2',
    'execute as @a[scores={bt_exit=1..}] run function builder_tables:controller/exit',
    'scoreboard players reset @a[scores={bt_exit=1..}] bt_exit',
    'execute as @a[scores={bt_menu=1..}] run function builder_tables:controller/open',
    'scoreboard players reset @a[scores={bt_menu=1..}] bt_menu',
    'execute as @a[scores={bt_book=1..}] run function builder_tables_generated:controller_block/give_recipe',
    'scoreboard players reset @a[scores={bt_book=1..}] bt_book',
    'function builder_tables:dynamic_triggers',
    'function builder_tables:rotar',
    'function builder_tables_generated:preview/tick',
  ]
  put('data/builder_tables/functions/tick.mcfunction', mcfunction(mainTick))

  // 7. BANK SYSTEM FOR 1.20.1
  const bankRoot = 'data/builder_tables_generated/functions/bank/'
  put(
    bankRoot + 'init.mcfunction',
    mcfunction([
      'scoreboard objectives add bt_bank dummy',
      'scoreboard objectives add bt_deposit trigger',
      'scoreboard objectives add bt_withdraw trigger',
      'scoreboard objectives add bt_balance trigger',
      'scoreboard objectives add bt_bank_menu trigger',
      'scoreboard objectives add bt_has_card dummy',
      'scoreboard objectives add bt_temp dummy',
      'scoreboard objectives add bt_temp_emeralds dummy',
      'scoreboard objectives add bt_temp_blocks dummy',
      'scoreboard objectives add bt_bank_timer dummy',
      'scoreboard objectives add bt_interest dummy',
      'scoreboard objectives add bt_interest_math dummy',
      'scoreboard objectives add bt_card_used minecraft.used:minecraft.warped_fungus_on_a_stick',
      'scoreboard players set #ten bt_interest_math 10',
      'scoreboard players set #hundred bt_interest_math 100',
      'scoreboard players set #tier1_limit bt_interest_math 25000',
      'scoreboard players set #tier1_max bt_interest_math 2500',
      'scoreboard players set #cap bt_interest_math 5000',
      'scoreboard players set #nine bt_price 9',
    ]),
  )

  put(
    bankRoot + 'tick.mcfunction',
    mcfunction([
      'scoreboard players enable @a bt_deposit',
      'scoreboard players enable @a bt_withdraw',
      'scoreboard players enable @a bt_balance',
      'scoreboard players enable @a bt_bank_menu',
      'execute as @a[scores={bt_card_used=1..},nbt={SelectedItem:{id:"minecraft:warped_fungus_on_a_stick",tag:{builder_tables_bank_card:1b}}}] run function builder_tables_generated:bank/open',
      'execute as @a[scores={bt_card_used=1..},nbt={Inventory:[{Slot:-106b,id:"minecraft:warped_fungus_on_a_stick",tag:{builder_tables_bank_card:1b}}]}] run function builder_tables_generated:bank/open',
      'scoreboard players reset @a[scores={bt_card_used=1..}] bt_card_used',
      'execute as @a[scores={bt_deposit=1}] run function builder_tables_generated:bank/deposit_64_emeralds',
      'execute as @a[scores={bt_deposit=2}] run function builder_tables_generated:bank/deposit_64_blocks',
      'execute as @a[scores={bt_deposit=3}] run function builder_tables_generated:bank/deposit_all',
      'scoreboard players reset @a[scores={bt_deposit=1..}] bt_deposit',
      'execute as @a[scores={bt_withdraw=1}] run function builder_tables_generated:bank/withdraw_64_emeralds',
      'execute as @a[scores={bt_withdraw=2}] run function builder_tables_generated:bank/withdraw_64_blocks',
      'scoreboard players reset @a[scores={bt_withdraw=1..}] bt_withdraw',
      'execute as @a[scores={bt_balance=1..}] run function builder_tables_generated:bank/balance',
      'scoreboard players reset @a[scores={bt_balance=1..}] bt_balance',
      'execute as @a[scores={bt_bank_menu=1..}] run function builder_tables_generated:bank/open',
      'scoreboard players reset @a[scores={bt_bank_menu=1..}] bt_bank_menu',
      'scoreboard players add #timer bt_bank_timer 1',
      'execute if score #timer bt_bank_timer matches 24000.. run function builder_tables_generated:bank/apply_interest',
      'execute if score #timer bt_bank_timer matches 24000.. run scoreboard players set #timer bt_bank_timer 0',
    ]),
  )

  put(
    bankRoot + 'open.mcfunction',
    mcfunction([
      'playsound minecraft:block.amethyst_block.chime player @s ~ ~ ~ 1 1.3',
      'tellraw @s ["",{"text":"======== ","color":"dark_gray"},{"text":"[ CUENTA BANCARIA - BUILDER TABLES ]","color":"gold","bold":true},{"text":" ========","color":"dark_gray"}]',
      'function builder_tables_generated:bank/balance',
      'tellraw @s ["",' +
        JSON.stringify({
          text: '[ +64 Esmeraldas ]',
          color: 'green',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_deposit set 1',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Depositar 64 esmeraldas (+64)',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ +64 Bloques (+576) ]',
          color: 'green',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_deposit set 2',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Depositar 64 bloques de esmeralda (+576)',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ +Depositar TODO ]',
          color: 'dark_green',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_deposit set 3',
          },
          hoverEvent: {
            action: 'show_text',
            contents:
              'Depositar todas las esmeraldas y bloques del inventario',
          },
        }) +
        ']',
      'tellraw @s ["",' +
        JSON.stringify({
          text: '[ -64 Esmeraldas ]',
          color: 'yellow',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_withdraw set 1',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Retirar 64 esmeraldas (-64)',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ -64 Bloques (-576) ]',
          color: 'gold',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_withdraw set 2',
          },
          hoverEvent: {
            action: 'show_text',
            contents: 'Retirar 64 bloques de esmeralda (-576)',
          },
        }) +
        ',{"text":"  "},' +
        JSON.stringify({
          text: '[ 💰 Consultar Saldo ]',
          color: 'aqua',
          bold: true,
          clickEvent: {
            action: 'run_command',
            value: '/trigger bt_balance set 1',
          },
          hoverEvent: { action: 'show_text', contents: 'Ver saldo actual' },
        }) +
        ']',
      'tellraw @s {"text":"Interés diario: 10% hasta 25,000♦ (luego 1% sobre excedente).","color":"gray"}',
      'tellraw @s {"text":"======================================================","color":"dark_gray"}',
    ]),
  )

  put(
    bankRoot + 'balance.mcfunction',
    mcfunction([
      'tellraw @s [{"text":"[Banco] Saldo actual: ","color":"gold"},{"score":{"name":"@s","objective":"bt_bank"},"color":"green","bold":true},{"text":" esmeraldas.","color":"gold"}]',
      'title @s actionbar [{"text":"Saldo Tarjeta: ","color":"gold"},{"score":{"name":"@s","objective":"bt_bank"},"color":"green"},{"text":" esmeraldas","color":"gold"}]',
    ]),
  )

  put(
    bankRoot + 'deposit_64_emeralds.mcfunction',
    mcfunction([
      'execute store result score @s bt_temp run clear @s minecraft:emerald 0',
      'execute if score @s bt_temp matches 64.. run clear @s minecraft:emerald 64',
      'execute if score @s bt_temp matches 64.. run scoreboard players add @s bt_bank 64',
      'execute if score @s bt_temp matches 64.. run playsound minecraft:entity.experience_orb.pickup player @s ~ ~ ~ 1 1.2',
      'execute if score @s bt_temp matches 64.. run tellraw @s [{"text":"[Banco] +64 esmeraldas depositadas. Nuevo saldo: ","color":"green"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
      'execute unless score @s bt_temp matches 64.. run tellraw @s {"text":"[Banco] No tienes 64 esmeraldas sueltas en tu inventario.","color":"red"}',
    ]),
  )
  put(
    bankRoot + 'deposit_64_blocks.mcfunction',
    mcfunction([
      'execute store result score @s bt_temp run clear @s minecraft:emerald_block 0',
      'execute if score @s bt_temp matches 64.. run clear @s minecraft:emerald_block 64',
      'execute if score @s bt_temp matches 64.. run scoreboard players add @s bt_bank 576',
      'execute if score @s bt_temp matches 64.. run playsound minecraft:entity.experience_orb.pickup player @s ~ ~ ~ 1 1.2',
      'execute if score @s bt_temp matches 64.. run tellraw @s [{"text":"[Banco] +64 bloques depositados (+576 esmeraldas). Nuevo saldo: ","color":"green"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
      'execute unless score @s bt_temp matches 64.. run tellraw @s {"text":"[Banco] No tienes 64 bloques de esmeralda en tu inventario.","color":"red"}',
    ]),
  )
  put(
    bankRoot + 'deposit_all.mcfunction',
    mcfunction([
      'scoreboard players set #nine bt_price 9',
      'execute store result score @s bt_temp_emeralds run clear @s minecraft:emerald',
      'execute store result score @s bt_temp_blocks run clear @s minecraft:emerald_block',
      'scoreboard players operation @s bt_temp_blocks *= #nine bt_price',
      'scoreboard players operation @s bt_temp_emeralds += @s bt_temp_blocks',
      'execute if score @s bt_temp_emeralds matches 1.. run scoreboard players operation @s bt_bank += @s bt_temp_emeralds',
      'execute if score @s bt_temp_emeralds matches 1.. run playsound minecraft:entity.experience_orb.pickup player @s ~ ~ ~ 1 1.2',
      'execute if score @s bt_temp_emeralds matches 1.. run tellraw @s [{"text":"[Banco] Se han depositado ","color":"green"},{"score":{"name":"@s","objective":"bt_temp_emeralds"},"color":"gold"},{"text":" esmeraldas en total. Saldo actual: ","color":"green"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
      'execute unless score @s bt_temp_emeralds matches 1.. run tellraw @s {"text":"[Banco] No tienes esmeraldas ni bloques en el inventario.","color":"red"}',
    ]),
  )
  put(
    bankRoot + 'withdraw_64_emeralds.mcfunction',
    mcfunction([
      'scoreboard players operation @s bt_temp = @s bt_bank',
      'execute if score @s bt_temp matches 64.. run scoreboard players remove @s bt_bank 64',
      'execute if score @s bt_temp matches 64.. run give @s minecraft:emerald 64',
      'execute if score @s bt_temp matches 64.. run playsound minecraft:entity.item.pickup player @s ~ ~ ~ 1 1',
      'execute if score @s bt_temp matches 64.. run tellraw @s [{"text":"[Banco] Has retirado 64 esmeraldas. Saldo restante: ","color":"yellow"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
      'execute unless score @s bt_temp matches 64.. run tellraw @s {"text":"[Banco] Saldo insuficiente para retirar 64 esmeraldas.","color":"red"}',
    ]),
  )
  put(
    bankRoot + 'withdraw_64_blocks.mcfunction',
    mcfunction([
      'scoreboard players operation @s bt_temp = @s bt_bank',
      'execute if score @s bt_temp matches 576.. run scoreboard players remove @s bt_bank 576',
      'execute if score @s bt_temp matches 576.. run give @s minecraft:emerald_block 64',
      'execute if score @s bt_temp matches 576.. run playsound minecraft:entity.item.pickup player @s ~ ~ ~ 1 1',
      'execute if score @s bt_temp matches 576.. run tellraw @s [{"text":"[Banco] Has retirado 64 bloques de esmeralda. Saldo restante: ","color":"yellow"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
      'execute unless score @s bt_temp matches 576.. run tellraw @s {"text":"[Banco] Saldo insuficiente para retirar 64 bloques (requiere 576 esmeraldas).","color":"red"}',
    ]),
  )
  put(
    bankRoot + 'apply_interest.mcfunction',
    mcfunction([
      'execute as @a run function builder_tables_generated:bank/player_interest',
    ]),
  )
  put(
    bankRoot + 'player_interest.mcfunction',
    mcfunction([
      'execute if score @s bt_bank matches ..25000 run scoreboard players operation @s bt_interest = @s bt_bank',
      'execute if score @s bt_bank matches ..25000 run scoreboard players operation @s bt_interest /= #ten bt_interest_math',
      'execute if score @s bt_bank matches 25001.. run scoreboard players operation @s bt_temp = @s bt_bank',
      'execute if score @s bt_bank matches 25001.. run scoreboard players operation @s bt_temp -= #tier1_limit bt_interest_math',
      'execute if score @s bt_bank matches 25001.. run scoreboard players operation @s bt_temp /= #hundred bt_interest_math',
      'execute if score @s bt_bank matches 25001.. run scoreboard players operation @s bt_interest = #tier1_max bt_interest_math',
      'execute if score @s bt_bank matches 25001.. run scoreboard players operation @s bt_interest += @s bt_temp',
      'execute if score @s bt_interest matches 5001.. run scoreboard players operation @s bt_interest = #cap bt_interest_math',
      'execute if score @s bt_interest matches 1.. run scoreboard players operation @s bt_bank += @s bt_interest',
      'execute if score @s bt_interest matches 1.. run playsound minecraft:block.amethyst_block.chime player @s ~ ~ ~ 0.8 1.2',
      'execute if score @s bt_interest matches 1.. run title @s actionbar [{"text":"+ ","color":"green","bold":true},{"score":{"name":"@s","objective":"bt_interest"},"color":"green","bold":true},{"text":" esmeraldas en intereses bancarios","color":"gold"}]',
    ]),
  )

  structures.forEach((structure) => {
    const { id } = structure.analysis
    put(
      bankRoot + `charge_${id}.mcfunction`,
      mcfunction([
        'scoreboard players operation @s bt_temp = @s bt_bank',
        'execute if score @s bt_bank >= @s bt_price run scoreboard players operation @s bt_bank -= @s bt_price',
        'execute if score @s bt_temp >= @s bt_price run tellraw @s [{"text":"[Banco] Pago completado con tu Tarjeta Bancaria. Saldo restante: ","color":"green"},{"score":{"name":"@s","objective":"bt_bank"},"color":"gold"}]',
        `execute if score @s bt_temp >= @s bt_price run function builder_tables:dynamic/build_${id}`,
        'execute if score @s bt_temp >= @s bt_price run return 1',
        'scoreboard players operation @s bt_price -= @s bt_bank',
        'scoreboard players set @s bt_bank 0',
        'tellraw @s [{"text":"[Banco] Se aplicaron ","color":"yellow"},{"score":{"name":"@s","objective":"bt_temp"},"color":"gold"},{"text":" esmeraldas de tu Tarjeta Bancaria. El resto se cobrará del inventario.","color":"yellow"}]',
      ]),
    )
  })

  // 8. SURVEYOR & DEMOLITION FOR 1.20.1
  const survRoot = 'data/builder_tables_generated/functions/surveyor/'
  put(
    survRoot + 'placed.mcfunction',
    mcfunction([
      'execute at @e[type=minecraft:marker,tag=bt_surveyor_anchor,distance=..0.5] run kill @e[type=minecraft:interaction,tag=bt_surv_interact,distance=..1]',
      'kill @e[type=minecraft:marker,tag=bt_surveyor_anchor,distance=..0.5]',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_surveyor_anchor"]}',
      'summon minecraft:interaction ~0.5 ~-0.02 ~0.5 {width:1.05f,height:1.05f,response:1b,Tags:["bt_interact","bt_surv_interact"]}',
      'playsound minecraft:block.note_block.chime player @a ~ ~ ~ 1 1.5',
      'tellraw @s [{"text":"[Topografía] ","color":"aqua","bold":true},{"text":"Bloque de Topografía y Obras colocado. Haz clic derecho en él para abrir el Centro de Control.","color":"gold"}]',
    ]),
  )

  put(
    survRoot + 'pickup_block.mcfunction',
    mcfunction([
      'execute unless entity @e[type=minecraft:marker,tag=bt_surveyor_anchor,distance=..12,limit=1] run tellraw @s {"text":"[Topografía] Acércate al Bloque de Topografía para recogerlo.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surveyor_anchor,distance=..12,limit=1] run return 0',
      'execute at @e[type=minecraft:marker,tag=bt_surveyor_anchor,sort=nearest,distance=..12,limit=1] run setblock ~ ~ ~ air destroy',
      'execute at @e[type=minecraft:marker,tag=bt_surveyor_anchor,sort=nearest,distance=..12,limit=1] run kill @e[type=minecraft:item,nbt={Item:{id:"minecraft:note_block"}},distance=..2]',
      'execute at @e[type=minecraft:marker,tag=bt_surveyor_anchor,sort=nearest,distance=..12,limit=1] run kill @e[type=minecraft:interaction,tag=bt_surv_interact,distance=..1.5]',
      'kill @e[type=minecraft:marker,tag=bt_surveyor_anchor,sort=nearest,distance=..12,limit=1]',
      'function builder_tables:give_surveyor_block_only',
      'playsound minecraft:entity.item.pickup player @s ~ ~ ~ 1 1.2',
    ]),
  )

  put(
    survRoot + 'open.mcfunction',
    mcfunction([
      'playsound minecraft:block.note_block.chime player @s ~ ~ ~ 0.8 1.8',
      'tellraw @s ["",{"text":"======== ","color":"dark_gray"},{"text":"[ CENTRO DE TOPOGRAFÍA Y OBRAS ]","color":"gold","bold":true},{"text":" ========","color":"dark_gray"}]',
      'tellraw @s ["",{"text":"• ","color":"yellow"},{"text":"[ 📏 OBTENER CINTA ]","color":"aqua","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_give_tape set 1"},"hoverEvent":{"action":"show_text","contents":"Recibir la cinta de medición"}},{"text":"  "},{"text":"[ 📋 COPIAR A NBT ]","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_surv_copy set 1"},"hoverEvent":{"action":"show_text","contents":"Guardar área como archivo .NBT"}},{"text":"  "},{"text":"[ 💥 DEMOLER Y VENDER (75%) ]","color":"gold","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_surv_demo_ask set 1"},"hoverEvent":{"action":"show_text","contents":"Allana el terreno y cobra el 75% del valor en esmeraldas"}}]',
      'tellraw @s ["",{"text":"• ","color":"yellow"},{"text":"[ ✕ LIMPIAR ESQUINAS ]","color":"red","clickEvent":{"action":"run_command","value":"/trigger bt_surv_clear set 1"},"hoverEvent":{"action":"show_text","contents":"Reiniciar selección de esquinas"}},{"text":"  "},{"text":"[ 📦 RECOGER BLOQUE ]","color":"gold","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_pickup_surv set 1"},"hoverEvent":{"action":"show_text","contents":"Quitar el Bloque de Topografía del suelo y devolverlo a tu inventario (o dale clic izquierdo)"}}]',
      'tellraw @s {"text":"================================================","color":"dark_gray"}',
    ]),
  )

  put(
    survRoot + 'init.mcfunction',
    mcfunction([
      'scoreboard objectives add bt_surv_copy trigger',
      'scoreboard objectives add bt_surv_demo_ask trigger',
      'scoreboard objectives add bt_surv_demo_exec trigger',
      'scoreboard objectives add bt_surv_clear trigger',
      'scoreboard objectives add bt_give_tape trigger',
      'scoreboard objectives add bt_surv_step dummy',
      'scoreboard objectives add bt_surv_blocks dummy',
      'scoreboard objectives add bt_surv_payout dummy',
      'scoreboard objectives add bt_tape_used minecraft.used:minecraft.carrot_on_a_stick',
      'scoreboard objectives add bt_temp dummy',
      'scoreboard objectives add bt_bank dummy',
      'scoreboard objectives add bt_surv_rm_sb trigger',
    ]),
  )

  put(
    survRoot + 'tick.mcfunction',
    mcfunction([
      'scoreboard players enable @a bt_surv_copy',
      'scoreboard players enable @a bt_surv_demo_ask',
      'scoreboard players enable @a bt_surv_demo_exec',
      'scoreboard players enable @a bt_surv_clear',
      'scoreboard players enable @a bt_give_tape',
      'scoreboard players enable @a bt_surv_rm_sb',
      'execute as @a[scores={bt_give_tape=1..}] at @s run function builder_tables:give_tape',
      'scoreboard players reset @a[scores={bt_give_tape=1..}] bt_give_tape',
      'execute as @a[scores={bt_tape_used=1..},nbt={SelectedItem:{id:"minecraft:carrot_on_a_stick",tag:{builder_tables_surveyor_tape:1b}}}] at @s run function builder_tables_generated:surveyor/use_tape',
      'execute as @a[scores={bt_tape_used=1..},nbt={Inventory:[{Slot:-106b,id:"minecraft:carrot_on_a_stick",tag:{builder_tables_surveyor_tape:1b}}]}] at @s run function builder_tables_generated:surveyor/use_tape',
      'scoreboard players reset @a[scores={bt_tape_used=1..}] bt_tape_used',
      'execute as @a[scores={bt_surv_copy=1..}] at @s run function builder_tables_generated:surveyor/copy_nbt',
      'scoreboard players reset @a[scores={bt_surv_copy=1..}] bt_surv_copy',
      'execute as @a[scores={bt_surv_demo_ask=1..}] at @s run function builder_tables_generated:surveyor/open_demo_confirm',
      'scoreboard players reset @a[scores={bt_surv_demo_ask=1..}] bt_surv_demo_ask',
      'execute as @a[scores={bt_surv_demo_exec=1..}] at @s run function builder_tables_generated:surveyor/execute_demo',
      'scoreboard players reset @a[scores={bt_surv_demo_exec=1..}] bt_surv_demo_exec',
      'execute as @a[scores={bt_surv_clear=1..}] at @s run function builder_tables_generated:surveyor/clear_selection',
      'scoreboard players reset @a[scores={bt_surv_clear=1..}] bt_surv_clear',
      'execute as @a[scores={bt_surv_rm_sb=1..}] at @s run function builder_tables_generated:surveyor/remove_structure_block',
      'scoreboard players reset @a[scores={bt_surv_rm_sb=1..}] bt_surv_rm_sb',
      'execute as @e[type=minecraft:marker,tag=bt_surv_c1] at @s run particle minecraft:happy_villager ~0.5 ~1.1 ~0.5 0.1 0.1 0.1 0 2',
      'execute as @e[type=minecraft:marker,tag=bt_surv_c2] at @s run particle minecraft:wax_on ~0.5 ~1.1 ~0.5 0.1 0.1 0.1 0 2',
    ]),
  )

  put(
    survRoot + 'ray_corner_1.mcfunction',
    surveyorRaycast('builder_tables_generated:surveyor/hit_corner_1'),
  )
  put(
    survRoot + 'hit_corner_1.mcfunction',
    mcfunction([
      'tag @s add bt_surv_ray_hit',
      'kill @e[type=minecraft:marker,tag=bt_surv_c1]',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_surv_c1"]}',
      'execute store result score #x1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] Pos[0]',
      'execute store result score #y1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] Pos[1]',
      'execute store result score #z1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] Pos[2]',
      'particle minecraft:happy_villager ~0.5 ~1 ~0.5 0.3 0.3 0.3 0 15',
    ]),
  )
  put(
    survRoot + 'ray_corner_2.mcfunction',
    surveyorRaycast('builder_tables_generated:surveyor/hit_corner_2'),
  )
  put(
    survRoot + 'hit_corner_2.mcfunction',
    mcfunction([
      'tag @s add bt_surv_ray_hit',
      'kill @e[type=minecraft:marker,tag=bt_surv_c2]',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_surv_c2"]}',
      'execute store result score #x2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] Pos[0]',
      'execute store result score #y2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] Pos[1]',
      'execute store result score #z2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] Pos[2]',
      'particle minecraft:wax_on ~0.5 ~1 ~0.5 0.3 0.3 0.3 0 20',
    ]),
  )

  put(
    survRoot + 'use_tape.mcfunction',
    mcfunction([
      'scoreboard players operation #prev_step bt_temp = @s bt_surv_step',
      'execute if score #prev_step bt_temp matches 1 run function builder_tables_generated:surveyor/set_corner_2',
      'execute unless score #prev_step bt_temp matches 1 run function builder_tables_generated:surveyor/set_corner_1',
    ]),
  )
  put(
    survRoot + 'set_corner_1.mcfunction',
    mcfunction([
      'execute at @s run function builder_tables_generated:surveyor/ray_corner_1',
      'scoreboard players set @s bt_surv_step 1',
      'playsound minecraft:block.note_block.bell player @s ~ ~ ~ 1 1.6',
      'tellraw @s [{"text":"[Topografía] ","color":"aqua","bold":true},{"text":"Punto uno seleccionado en ","color":"green","bold":true},{"text":"[","color":"yellow"},{"score":{"name":"#x1","objective":"bt_temp"},"color":"gold","bold":true},{"text":", ","color":"yellow"},{"score":{"name":"#y1","objective":"bt_temp"},"color":"gold","bold":true},{"text":", ","color":"yellow"},{"score":{"name":"#z1","objective":"bt_temp"},"color":"gold","bold":true},{"text":"]","color":"yellow"}]',
    ]),
  )
  put(
    survRoot + 'set_corner_2.mcfunction',
    mcfunction([
      'execute at @s run function builder_tables_generated:surveyor/ray_corner_2',
      'scoreboard players set @s bt_surv_step 0',
      'playsound minecraft:block.anvil.land player @s ~ ~ ~ 0.8 1.4',
      'tellraw @s [{"text":"[Topografía] ","color":"aqua","bold":true},{"text":"Segundo punto seleccionado en ","color":"gold","bold":true},{"text":"[","color":"yellow"},{"score":{"name":"#x2","objective":"bt_temp"},"color":"gold","bold":true},{"text":", ","color":"yellow"},{"score":{"name":"#y2","objective":"bt_temp"},"color":"gold","bold":true},{"text":", ","color":"yellow"},{"score":{"name":"#z2","objective":"bt_temp"},"color":"gold","bold":true},{"text":"]","color":"yellow"}]',
    ]),
  )
  put(
    survRoot + 'clear_selection.mcfunction',
    mcfunction([
      'kill @e[type=minecraft:marker,tag=bt_surv_c1]',
      'kill @e[type=minecraft:marker,tag=bt_surv_c2]',
      'scoreboard players set @s bt_surv_step 0',
      'playsound minecraft:block.fire.extinguish player @s ~ ~ ~ 0.8 1.2',
      'tellraw @s {"text":"[Topografía] Selección de puntos reiniciada.","color":"gray"}',
    ]),
  )

  put(
    survRoot + 'place_structure_block.mcfunction',
    mcfunction([
      'kill @e[type=minecraft:marker,tag=bt_surv_sb]',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_surv_sb"]}',
      'execute store result entity @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] Pos[0] double 1 run scoreboard players get #sb_x bt_temp',
      'execute store result entity @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] Pos[1] double 1 run scoreboard players get #sb_y bt_temp',
      'execute store result entity @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] Pos[2] double 1 run scoreboard players get #sb_z bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] run setblock ~ ~ ~ minecraft:structure_block[mode=save]{mode:"SAVE",name:"mi_construccion",showboundingbox:1b} replace',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ sizeX int 1 run scoreboard players get #size_x bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ sizeY int 1 run scoreboard players get #size_y bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ sizeZ int 1 run scoreboard players get #size_z bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ posX int 1 run scoreboard players get #pos_x bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ posY int 1 run scoreboard players get #pos_y bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] store result block ~ ~ ~ posZ int 1 run scoreboard players get #pos_z bt_temp',
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] run particle minecraft:totem_of_undying ~0.5 ~1 ~0.5 1 1 1 0.1 30',
    ]),
  )

  put(
    survRoot + 'remove_structure_block.mcfunction',
    mcfunction([
      'execute at @e[type=minecraft:marker,tag=bt_surv_sb,limit=1] run setblock ~ ~ ~ air replace',
      'kill @e[type=minecraft:marker,tag=bt_surv_sb]',
      'gamemode survival @s',
      'playsound minecraft:block.fire.extinguish player @s ~ ~ ~ 0.8 1.4',
      'tellraw @s {"text":"[Topografía] Bloque de Estructuras retirado y modo Supervivencia restaurado.","color":"gray"}',
    ]),
  )

  put(
    survRoot + 'copy_nbt.mcfunction',
    mcfunction([
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run tellraw @s {"text":"[Topografía] Falta marcar el primer punto con la Cinta de Topógrafo.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run return 0',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run tellraw @s {"text":"[Topografía] Falta marcar el segundo punto con la Cinta de Topógrafo.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run return 0',
      'execute store result score #x1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[0]',
      'execute store result score #y1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[1]',
      'execute store result score #z1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[2]',
      'execute store result score #x2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[0]',
      'execute store result score #y2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[1]',
      'execute store result score #z2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[2]',
      'scoreboard players operation #min_x bt_temp = #x1 bt_temp',
      'scoreboard players operation #max_x bt_temp = #x2 bt_temp',
      'execute if score #x1 bt_temp > #x2 bt_temp run scoreboard players operation #min_x bt_temp = #x2 bt_temp',
      'execute if score #x1 bt_temp > #x2 bt_temp run scoreboard players operation #max_x bt_temp = #x1 bt_temp',
      'scoreboard players operation #min_y bt_temp = #y1 bt_temp',
      'scoreboard players operation #max_y bt_temp = #y2 bt_temp',
      'execute if score #y1 bt_temp > #y2 bt_temp run scoreboard players operation #min_y bt_temp = #y2 bt_temp',
      'execute if score #y1 bt_temp > #y2 bt_temp run scoreboard players operation #max_y bt_temp = #y1 bt_temp',
      'scoreboard players operation #min_z bt_temp = #z1 bt_temp',
      'scoreboard players operation #max_z bt_temp = #z2 bt_temp',
      'execute if score #z1 bt_temp > #z2 bt_temp run scoreboard players operation #min_z bt_temp = #z2 bt_temp',
      'execute if score #z1 bt_temp > #z2 bt_temp run scoreboard players operation #max_z bt_temp = #z1 bt_temp',
      'scoreboard players operation #size_x bt_temp = #max_x bt_temp',
      'scoreboard players operation #size_x bt_temp -= #min_x bt_temp',
      'scoreboard players add #size_x bt_temp 1',
      'scoreboard players operation #size_y bt_temp = #max_y bt_temp',
      'scoreboard players operation #size_y bt_temp -= #min_y bt_temp',
      'scoreboard players add #size_y bt_temp 1',
      'scoreboard players operation #size_z bt_temp = #max_z bt_temp',
      'scoreboard players operation #size_z bt_temp -= #min_z bt_temp',
      'scoreboard players add #size_z bt_temp 1',
      'execute if score #size_x bt_temp matches 49.. run tellraw @s [{"text":"[Topografía] Aviso: el ancho supera 48 bloques (límite de Bloque de Estructuras). Se delimitarán los primeros 48.","color":"yellow"}]',
      'execute if score #size_x bt_temp matches 49.. run scoreboard players set #size_x bt_temp 48',
      'execute if score #size_y bt_temp matches 49.. run scoreboard players set #size_y bt_temp 48',
      'execute if score #size_z bt_temp matches 49.. run scoreboard players set #size_z bt_temp 48',
      'scoreboard players operation #sb_x bt_temp = #min_x bt_temp',
      'scoreboard players operation #sb_y bt_temp = #min_y bt_temp',
      'scoreboard players operation #sb_z bt_temp = #min_z bt_temp',
      'scoreboard players set #pos_x bt_temp 0',
      'scoreboard players set #pos_y bt_temp 1',
      'scoreboard players set #pos_z bt_temp 0',
      'execute if score #min_y bt_temp matches -62.. run scoreboard players remove #sb_y bt_temp 1',
      'execute if score #min_y bt_temp matches ..-63 run scoreboard players set #pos_y bt_temp 0',
      'function builder_tables_generated:surveyor/place_structure_block',
      'gamemode creative @s',
      'playsound minecraft:block.beacon.activate player @s ~ ~ ~ 1 1.2',
      'tellraw @s ["",{"text":"======== ","color":"dark_gray"},{"text":"[ DELIMITACIÓN DE PLANO NBT ]","color":"gold","bold":true},{"text":" ========","color":"dark_gray"}]',
      'tellraw @s [{"text":"✔ ","color":"green","bold":true},{"text":"Caja delimitadora generada cubriendo exactamente tu obra.","color":"white"}]',
      'tellraw @s [{"text":"• Dimensiones: ","color":"gray"},{"score":{"name":"#size_x","objective":"bt_temp"},"color":"yellow"},{"text":" x ","color":"gray"},{"score":{"name":"#size_y","objective":"bt_temp"},"color":"yellow"},{"text":" x ","color":"gray"},{"score":{"name":"#size_z","objective":"bt_temp"},"color":"yellow"},{"text":" bloques.","color":"gray"}]',
      'tellraw @s [{"text":"👉 Haz clic derecho en el Bloque de Estructura, escribe el nombre y pulsa ","color":"green"},{"text":"[GUARDAR]","color":"gold","bold":true},{"text":".","color":"green"}]',
      'tellraw @s ["",{"text":"[ 🛡 GUARDADO LISTO: RETIRAR BLOQUE Y VOLVER A SURVIVAL ]","color":"green","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_surv_rm_sb set 1"},"hoverEvent":{"action":"show_text","contents":"Quitar el bloque de estructura y regresar a supervivencia"}}]',
      'tellraw @s {"text":"================================================","color":"dark_gray"}',
    ]),
  )

  put(
    survRoot + 'open_demo_confirm.mcfunction',
    mcfunction([
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run tellraw @s {"text":"[Topografía] Marca el primer punto con la Cinta antes de demoler.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run return 0',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run tellraw @s {"text":"[Topografía] Marca el segundo punto con la Cinta antes de demoler.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run return 0',
      'tellraw @s [{"text":"[Topografía] ¡ATENCIÓN! Haz clic aquí para: ","color":"gold"},{"text":"[ 💥 CONFIRMAR DEMOLICIÓN Y COBRAR 75% ]","color":"red","bold":true,"clickEvent":{"action":"run_command","value":"/trigger bt_surv_demo_exec set 1"},"hoverEvent":{"action":"show_text","contents":"Allana el terreno entre los 2 puntos y abona el 75% de los materiales"}}]',
    ]),
  )

  put(
    survRoot + 'demo_step_x.mcfunction',
    mcfunction([
      'execute store result entity @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] Pos[0] double 1 run scoreboard players get #cur_x bt_temp',
      'scoreboard players operation #rem_x bt_temp = #max_x bt_temp',
      'scoreboard players operation #rem_x bt_temp -= #cur_x bt_temp',
      'execute if score #rem_x bt_temp matches 31.. at @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] store result score #step_b bt_temp run fill ~ ~ ~ ~31 ~ ~ air',
      'execute if score #rem_x bt_temp matches 31.. run scoreboard players operation #total_blocks bt_temp += #step_b bt_temp',
      'execute if score #rem_x bt_temp matches 31.. run scoreboard players add #cur_x bt_temp 32',
      'execute if score #rem_x bt_temp matches 0..30 at @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] unless block ~ ~ ~ air unless block ~ ~ ~ bedrock run scoreboard players add #total_blocks bt_temp 1',
      'execute if score #rem_x bt_temp matches 0..30 at @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] unless block ~ ~ ~ bedrock run setblock ~ ~ ~ air',
      'execute if score #rem_x bt_temp matches 0..30 run scoreboard players add #cur_x bt_temp 1',
      'execute if score #cur_x bt_temp <= #max_x bt_temp run function builder_tables_generated:surveyor/demo_step_x',
    ]),
  )
  put(
    survRoot + 'demo_step_z.mcfunction',
    mcfunction([
      'execute store result entity @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] Pos[2] double 1 run scoreboard players get #cur_z bt_temp',
      'scoreboard players operation #cur_x bt_temp = #min_x bt_temp',
      'function builder_tables_generated:surveyor/demo_step_x',
      'scoreboard players add #cur_z bt_temp 1',
      'execute if score #cur_z bt_temp <= #max_z bt_temp run function builder_tables_generated:surveyor/demo_step_z',
    ]),
  )
  put(
    survRoot + 'demo_layer.mcfunction',
    mcfunction([
      'execute store result entity @e[type=minecraft:marker,tag=bt_demo_cursor,limit=1] Pos[1] double 1 run scoreboard players get #cur_y bt_temp',
      'scoreboard players operation #cur_z bt_temp = #min_z bt_temp',
      'function builder_tables_generated:surveyor/demo_step_z',
      'scoreboard players add #cur_y bt_temp 1',
      'execute if score #cur_y bt_temp <= #max_y bt_temp run function builder_tables_generated:surveyor/demo_layer',
    ]),
  )

  put(
    survRoot + 'execute_demo.mcfunction',
    mcfunction([
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run tellraw @s {"text":"[Topografía] Falta marcar el primer punto con la Cinta.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run return 0',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run tellraw @s {"text":"[Topografía] Falta marcar el segundo punto con la Cinta.","color":"red"}',
      'execute unless entity @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run return 0',
      'execute store result score #x1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[0]',
      'execute store result score #y1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[1]',
      'execute store result score #z1 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c1,sort=nearest,limit=1] Pos[2]',
      'execute store result score #x2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[0]',
      'execute store result score #y2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[1]',
      'execute store result score #z2 bt_temp run data get entity @e[type=minecraft:marker,tag=bt_surv_c2,sort=nearest,limit=1] Pos[2]',
      'scoreboard players operation #min_x bt_temp = #x1 bt_temp',
      'scoreboard players operation #max_x bt_temp = #x2 bt_temp',
      'execute if score #x1 bt_temp > #x2 bt_temp run scoreboard players operation #min_x bt_temp = #x2 bt_temp',
      'execute if score #x1 bt_temp > #x2 bt_temp run scoreboard players operation #max_x bt_temp = #x1 bt_temp',
      'scoreboard players operation #min_y bt_temp = #y1 bt_temp',
      'scoreboard players operation #max_y bt_temp = #y2 bt_temp',
      'execute if score #y1 bt_temp > #y2 bt_temp run scoreboard players operation #min_y bt_temp = #y2 bt_temp',
      'execute if score #y1 bt_temp > #y2 bt_temp run scoreboard players operation #max_y bt_temp = #y1 bt_temp',
      'scoreboard players operation #min_z bt_temp = #z1 bt_temp',
      'scoreboard players operation #max_z bt_temp = #z2 bt_temp',
      'execute if score #z1 bt_temp > #z2 bt_temp run scoreboard players operation #min_z bt_temp = #z2 bt_temp',
      'execute if score #z1 bt_temp > #z2 bt_temp run scoreboard players operation #max_z bt_temp = #z1 bt_temp',
      'execute if score #min_y bt_temp matches ..-63 run scoreboard players set #min_y bt_temp -63',
      'execute if score #max_y bt_temp < #min_y bt_temp run scoreboard players operation #max_y bt_temp = #min_y bt_temp',
      'kill @e[type=minecraft:marker,tag=bt_demo_cursor]',
      'summon minecraft:marker ~ ~ ~ {Tags:["bt_demo_cursor"]}',
      'scoreboard players operation #cur_y bt_temp = #min_y bt_temp',
      'scoreboard players set #total_blocks bt_temp 0',
      'execute if score #cur_y bt_temp <= #max_y bt_temp run function builder_tables_generated:surveyor/demo_layer',
      'kill @e[type=minecraft:marker,tag=bt_demo_cursor]',
      'scoreboard players operation @s bt_surv_blocks = #total_blocks bt_temp',
      'scoreboard players set #c75 bt_temp 75',
      'scoreboard players set #c1000 bt_temp 1000',
      'scoreboard players operation @s bt_surv_payout = @s bt_surv_blocks',
      'scoreboard players operation @s bt_surv_payout *= #c75 bt_temp',
      'scoreboard players operation @s bt_surv_payout /= #c1000 bt_temp',
      'execute if score @s bt_surv_blocks matches 1.. if score @s bt_surv_payout matches 0 run scoreboard players set @s bt_surv_payout 1',
      'scoreboard players operation #cash_pay bt_temp = @s bt_surv_payout',
      'execute if score #cash_pay bt_temp matches 65.. run scoreboard players set #cash_pay bt_temp 64',
      'scoreboard players operation @s bt_change = #cash_pay bt_temp',
      'execute if score @s bt_change matches 1.. run function builder_tables_generated:payment/give_change',
      'scoreboard players operation #bank_dep bt_temp = @s bt_surv_payout',
      'scoreboard players operation #bank_dep bt_temp -= #cash_pay bt_temp',
      'execute if score #bank_dep bt_temp matches 1.. run scoreboard players operation @s bt_bank += #bank_dep bt_temp',
      'playsound minecraft:entity.generic.explode player @s ~ ~ ~ 1 0.8',
      'playsound minecraft:block.anvil.destroy player @s ~ ~ ~ 1 1',
      'execute at @e[type=minecraft:marker,tag=bt_surv_c1,limit=1] run particle minecraft:explosion ~ ~ ~ 2 2 2 0 10',
      'execute at @e[type=minecraft:marker,tag=bt_surv_c2,limit=1] run particle minecraft:poof ~ ~ ~ 2 2 2 0 15',
      'tellraw @s [{"text":"[Topografía] ","color":"gold","bold":true},{"text":"¡Área demolida y allanada exitosamente!","color":"green","bold":true}]',
      'execute if score @s bt_surv_blocks matches 0 run tellraw @s [{"text":"[Topografía] ","color":"aqua"},{"text":"El área seleccionada ya estaba vacía (0 bloques demolidos).","color":"gray"}]',
      'execute if score @s bt_surv_blocks matches 1.. run tellraw @s [{"text":"[Topografía] ","color":"gold"},{"text":"Bloques demolidos: ","color":"yellow"},{"score":{"name":"@s","objective":"bt_surv_blocks"},"color":"green","bold":true},{"text":" | Liquidación (75%): ","color":"yellow"},{"score":{"name":"@s","objective":"bt_surv_payout"},"color":"green","bold":true},{"text":" esmeraldas.","color":"gold"}]',
      'execute if score #bank_dep bt_temp matches 1.. run tellraw @s [{"text":"[Banco] ","color":"dark_aqua"},{"score":{"name":"#bank_dep","objective":"bt_temp"},"color":"gold"},{"text":" esmeraldas excedentes han sido guardadas en tu Tarjeta Bancaria.","color":"aqua"}]',
      'function builder_tables_generated:surveyor/clear_selection',
    ]),
  )
}
