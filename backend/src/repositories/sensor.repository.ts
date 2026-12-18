import { Prisma } from "@prisma/client"; import { type SensorStatus, type SensorType, type UserRole } from "../types/domain-enums"; import { prisma } from "../config/database"; import { farmScope, type FarmActor } from "./farm.repository";
export interface SensorListOptions { search?:string;farmId?:string;zoneId?:string;deviceId?:string;type?:SensorType;status?:SensorStatus;page:number;limit:number; }
const deviceInclude={device:{select:{id:true,deviceCode:true,name:true,status:true,zoneId:true,zone:{select:{id:true,name:true,farmId:true,farm:{select:{id:true,name:true,ownerId:true,status:true}}}}}}} satisfies Prisma.SensorInclude;
const readingSelect={id:true,value:true,source:true,recordedAt:true,receivedAt:true} satisfies Prisma.SensorReadingSelect;
type SensorWithDevice = Prisma.SensorGetPayload<{ include: typeof deviceInclude }>;
async function attachLatestReading(sensor: SensorWithDevice) {
  const latest = await prisma.sensorReading.findFirst({ where: { sensorId: sensor.id }, orderBy: { recordedAt: "desc" }, select: readingSelect });
  return { ...sensor, readings: latest ? [latest] : [] };
}
async function attachLatestReadings(sensors: SensorWithDevice[]) {
  return Promise.all(sensors.map(attachLatestReading));
}
function scope(actor:{id:string;role:UserRole}):Prisma.SensorWhereInput{return{device:{zone:{farm:farmScope(actor as FarmActor)}}};} function where(actor:FarmActor,o:Partial<SensorListOptions>):Prisma.SensorWhereInput{return{AND:[scope(actor),o.farmId?{device:{zone:{farmId:o.farmId}}}:{},o.zoneId?{device:{zoneId:o.zoneId}}:{},o.deviceId?{deviceId:o.deviceId}:{},o.type?{type:o.type}:{},o.status?{status:o.status}:{},o.search?{OR:[{sensorCode:{contains:o.search.toUpperCase()}},{name:{contains:o.search}}]}:{}]};}
export const sensorRepository={
 async list(actor:FarmActor,o:SensorListOptions){const filter=where(actor,o);const[rawItems,total]=await prisma.$transaction([prisma.sensor.findMany({where:filter,include:deviceInclude,orderBy:{createdAt:"desc"},skip:(o.page-1)*o.limit,take:o.limit}),prisma.sensor.count({where:filter})]);const items=await attachLatestReadings(rawItems);return{items,total};},
 async findAccessibleById(id:string,actor:FarmActor){const s=await prisma.sensor.findFirst({where:{id,AND:[scope(actor)]},include:deviceInclude});return s?attachLatestReading(s):null;}, findAccessContext(id:string){return prisma.sensor.findUnique({where:{id},select:{id:true,deviceId:true,status:true,type:true,sensorCode:true,name:true,device:{select:{id:true,status:true,zone:{select:{farmId:true}}}}}});}, async findByDeviceAndCode(deviceId:string,sensorCode:string){const s=await prisma.sensor.findUnique({where:{deviceId_sensorCode:{deviceId,sensorCode}},include:deviceInclude});return s?attachLatestReading(s):null;}, async create(data:Prisma.SensorUncheckedCreateInput){const s=await prisma.sensor.create({data,include:deviceInclude});return attachLatestReading(s);}, async update(id:string,data:Prisma.SensorUpdateInput){const s=await prisma.sensor.update({where:{id},data,include:deviceInclude});return attachLatestReading(s);},
 async remove(id: string) {
   return prisma.$transaction(async (tx) => {
     const rules = await tx.automationRule.findMany({ where: { sensorId: id }, select: { id: true } });
     const ruleIds = rules.map((r) => r.id);
     if (ruleIds.length > 0) {
       await tx.deviceCommand.updateMany({ where: { automationRuleId: { in: ruleIds } }, data: { automationRuleId: null } });
       await tx.automationRule.deleteMany({ where: { id: { in: ruleIds } } });
     }
     await tx.alert.deleteMany({ where: { sensorId: id } });
     await tx.alertRule.deleteMany({ where: { sensorId: id } });
     await tx.sensorReading.deleteMany({ where: { sensorId: id } });
     return tx.sensor.delete({ where: { id } });
   }, { timeout: 60000, maxWait: 15000 });
 },
 async summary(actor:FarmActor){const filter=where(actor,{});const[total,active,inactive,withData]=await prisma.$transaction([prisma.sensor.count({where:filter}),prisma.sensor.count({where:{AND:[filter,{status:"ACTIVE"}]}}),prisma.sensor.count({where:{AND:[filter,{status:"INACTIVE"}]}}),prisma.sensor.count({where:{AND:[filter,{readings:{some:{}}}]}})]);return{total,active,inactive,withData,withoutData:total-withData};},
 async latestForZone(zoneId:string,actor:FarmActor){const raw=await prisma.sensor.findMany({where:{AND:[scope(actor),{status:"ACTIVE"},{device:{zoneId}}]},include:deviceInclude,orderBy:{createdAt:"asc"}});return attachLatestReadings(raw);}, async latestForDevice(deviceId:string,actor:FarmActor){const raw=await prisma.sensor.findMany({where:{AND:[scope(actor),{deviceId}]},include:deviceInclude,orderBy:{createdAt:"asc"}});return attachLatestReadings(raw);},
};
