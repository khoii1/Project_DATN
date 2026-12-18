import { Prisma } from "@prisma/client"; import { type SensorStatus, type SensorType, type UserRole } from "../types/domain-enums"; import { prisma } from "../config/database"; import { farmScope, type FarmActor } from "./farm.repository";
export interface SensorListOptions { search?:string;farmId?:string;zoneId?:string;deviceId?:string;type?:SensorType;status?:SensorStatus;page:number;limit:number; }
const include={device:{select:{id:true,deviceCode:true,name:true,status:true,zoneId:true,zone:{select:{id:true,name:true,farmId:true,farm:{select:{id:true,name:true,ownerId:true,status:true}}}}}},readings:{orderBy:{recordedAt:"desc" as const},take:1,select:{id:true,value:true,source:true,recordedAt:true,receivedAt:true}}} satisfies Prisma.SensorInclude;
function scope(actor:{id:string;role:UserRole}):Prisma.SensorWhereInput{return{device:{zone:{farm:farmScope(actor as FarmActor)}}};} function where(actor:FarmActor,o:Partial<SensorListOptions>):Prisma.SensorWhereInput{return{AND:[scope(actor),o.farmId?{device:{zone:{farmId:o.farmId}}}:{},o.zoneId?{device:{zoneId:o.zoneId}}:{},o.deviceId?{deviceId:o.deviceId}:{},o.type?{type:o.type}:{},o.status?{status:o.status}:{},o.search?{OR:[{sensorCode:{contains:o.search.toUpperCase()}},{name:{contains:o.search}}]}:{}]};}
export const sensorRepository={
 async list(actor:FarmActor,o:SensorListOptions){const filter=where(actor,o);const[items,total]=await prisma.$transaction([prisma.sensor.findMany({where:filter,include,orderBy:{createdAt:"desc"},skip:(o.page-1)*o.limit,take:o.limit}),prisma.sensor.count({where:filter})]);return{items,total};},
 findAccessibleById(id:string,actor:FarmActor){return prisma.sensor.findFirst({where:{id,AND:[scope(actor)]},include});}, findAccessContext(id:string){return prisma.sensor.findUnique({where:{id},select:{id:true,deviceId:true,status:true,type:true,sensorCode:true,name:true,device:{select:{id:true,status:true,zone:{select:{farmId:true}}}}}});}, findByDeviceAndCode(deviceId:string,sensorCode:string){return prisma.sensor.findUnique({where:{deviceId_sensorCode:{deviceId,sensorCode}},include});}, create(data:Prisma.SensorUncheckedCreateInput){return prisma.sensor.create({data,include});},update(id:string,data:Prisma.SensorUpdateInput){return prisma.sensor.update({where:{id},data,include});},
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
 async latestForZone(zoneId:string,actor:FarmActor){return prisma.sensor.findMany({where:{AND:[scope(actor),{status:"ACTIVE"},{device:{zoneId}}]},include,orderBy:{createdAt:"asc"}});}, async latestForDevice(deviceId:string,actor:FarmActor){return prisma.sensor.findMany({where:{AND:[scope(actor),{deviceId}]},include,orderBy:{createdAt:"asc"}});},
};
